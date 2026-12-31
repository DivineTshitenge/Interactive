import type { Id } from "@/domain/common";
import type { ChapterScript, Condition, Scene, Target } from "@/engine/narrative/types";
import { effectsOf, sceneOrder, targetsOf, unreachableNodes } from "./script";

export type GraphIssueKind = "no-exit" | "choice-no-next" | "unreachable" | "contradictory" | "no-ending";

export interface SceneGraphIssue {
  kind: GraphIssueKind;
  sceneId: Id;
  nodeId?: Id;
  choiceId?: Id;
  message: string;
}

export interface SceneGraphEdge {
  from: Id;
  to: Id | null;
  toKind: "scene" | "ending" | "broken";
  label: string;
  important?: boolean;
  issue?: GraphIssueKind;
}

export interface SceneGraphNode {
  id: Id;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  isStart: boolean;
  issues: GraphIssueKind[];
}

export interface SceneGraph {
  width: number;
  height: number;
  nodes: SceneGraphNode[];
  edges: SceneGraphEdge[];
  issues: SceneGraphIssue[];
}

const BOX_W = 176;
const BOX_H = 56;
const COL_GAP = 56;
const ROW_GAP = 32;
const PAD = 28;

function targetKind(target: Target, scene: Scene, script: ChapterScript): SceneGraphEdge["toKind"] {
  if (typeof target === "string") return Object.hasOwn(scene.nodes, target) ? "scene" : "broken";
  if ("endingId" in target) return "ending";
  return Object.hasOwn(script.scenes, target.sceneId) ? "scene" : "broken";
}

function outgoingSceneIds(scene: Scene): Id[] {
  const ids: Id[] = [];
  for (const node of Object.values(scene.nodes)) {
    for (const target of targetsOf(node)) {
      if (typeof target === "object" && "sceneId" in target) ids.push(target.sceneId);
    }
  }
  if (scene.fallbackSceneId) ids.push(scene.fallbackSceneId);
  return ids;
}

function isTerminal(scene: Scene): boolean {
  if (scene.effects?.some((e) => e.type === "trigger_ending")) return true;
  return Object.values(scene.nodes).some((node) => {
    if (node.type === "end") return true;
    if (effectsOf(node).some((e) => e.type === "trigger_ending")) return true;
    return targetsOf(node).some((t) => typeof t === "object" && "endingId" in t);
  });
}

function hasSceneOrEndingExit(scene: Scene): boolean {
  const nodes = Object.values(scene.nodes);
  if (nodes.some((n) => n.type === "end")) return true;
  return nodes.some((n) => targetsOf(n).some((t) => typeof t === "object"));
}

function scenesReachingAFinish(script: ChapterScript): Set<Id> {
  const reverse = new Map<Id, Set<Id>>();
  for (const id of Object.keys(script.scenes)) reverse.set(id, new Set());
  for (const scene of Object.values(script.scenes)) {
    for (const dest of outgoingSceneIds(scene)) reverse.get(dest)?.add(scene.id);
  }
  const reached = new Set<Id>();
  const stack = Object.values(script.scenes).filter(isTerminal).map((s) => s.id);
  for (const id of stack) reached.add(id);
  while (stack.length) {
    const id = stack.pop()!;
    for (const pred of reverse.get(id) ?? []) {
      if (!reached.has(pred)) {
        reached.add(pred);
        stack.push(pred);
      }
    }
  }
  return reached;
}

function unreachableScenes(script: ChapterScript): Set<Id> {
  const lost = unreachableNodes(script);
  const ids = new Set<Id>();
  for (const scene of Object.values(script.scenes)) {
    if (Object.keys(scene.nodes).every((id) => lost.has(`${scene.id}/${id}`))) ids.add(scene.id);
  }
  return ids;
}

function atomKey(condition: Exclude<Condition, { type: "any" } | { type: "not" }>): string {
  switch (condition.type) {
    case "flag":
      return `flag:${condition.flag}`;
    case "event_occurred":
      return `event:${condition.eventId}`;
    case "knows":
      return `knows:${condition.characterId}:${condition.factId}:${condition.source ?? "*"}`;
    case "choice_made":
      return `choice:${condition.chapterId ?? ""}:${condition.nodeId}:${condition.choiceId}`;
    case "scene_visited":
      return `visited:${condition.sceneId}`;
    case "scene_unlocked":
      return `unlocked:${condition.sceneId}`;
    case "path_closed":
      return `path:${condition.pathId}`;
    case "stat":
      return `stat:${condition.stat}`;
    case "relationship":
      return `rel:${condition.characterId}:${condition.stat ?? ""}`;
    case "variable":
      return `var:${condition.characterId ?? ""}:${condition.variable}`;
  }
}

type Slot = { equals?: boolean | string | number; min?: number; max?: number };

function mergeSlot(slot: Slot, next: Slot): Slot | null {
  const merged: Slot = { ...slot };
  if (next.equals !== undefined) {
    if (merged.equals !== undefined && merged.equals !== next.equals) return null;
    merged.equals = next.equals;
  }
  if (next.min !== undefined) merged.min = merged.min === undefined ? next.min : Math.max(merged.min, next.min);
  if (next.max !== undefined) merged.max = merged.max === undefined ? next.max : Math.min(merged.max, next.max);
  if (merged.min !== undefined && merged.max !== undefined && merged.min > merged.max) return null;
  if (typeof merged.equals === "number") {
    if (merged.min !== undefined && merged.equals < merged.min) return null;
    if (merged.max !== undefined && merged.equals > merged.max) return null;
  }
  return merged;
}

/** Vrai si l'ensemble de conditions (ET) ne peut jamais être vrai. */
export function conditionsContradict(conditions: readonly Condition[]): boolean {
  const slots = new Map<string, Slot>();

  const add = (key: string, slot: Slot): boolean => {
    const merged = mergeSlot(slots.get(key) ?? {}, slot);
    if (!merged) return true;
    slots.set(key, merged);
    return false;
  };

  const walk = (list: readonly Condition[], negated: boolean): boolean => {
    for (const condition of list) {
      if (condition.type === "not") {
        if (walk([condition.condition], !negated)) return true;
        continue;
      }
      if (condition.type === "any") {
        if (condition.conditions.length === 0) return !negated;
        if (negated) {
          if (walk(condition.conditions, true)) return true;
        } else if (condition.conditions.every((inner) => conditionsContradict([inner]))) {
          return true;
        }
        continue;
      }
      const key = atomKey(condition);
      if (condition.type === "stat" || condition.type === "relationship" || (condition.type === "variable" && (typeof condition.equals === "number" || condition.min !== undefined || condition.max !== undefined))) {
        if (negated) continue;
        const discrete = condition.type === "variable" && typeof condition.equals === "number" ? { equals: condition.equals } : {};
        if (add(key, { min: "min" in condition ? condition.min : undefined, max: "max" in condition ? condition.max : undefined, ...discrete })) return true;
        continue;
      }
      if (condition.type === "variable" && condition.equals !== undefined && typeof condition.equals !== "number") {
        if (add(key, { equals: negated ? `__not:${String(condition.equals)}` : condition.equals })) return true;
        continue;
      }
      const equals = "equals" in condition ? (condition.equals ?? true) : true;
      if (add(key, { equals: negated ? !equals : equals })) return true;
    }
    return false;
  };

  return walk(conditions, false);
}

function collectIssues(script: ChapterScript): SceneGraphIssue[] {
  const issues: SceneGraphIssue[] = [];
  const unreachable = unreachableScenes(script);
  const finishing = scenesReachingAFinish(script);

  for (const scene of Object.values(script.scenes)) {
    if (unreachable.has(scene.id)) {
      issues.push({ kind: "unreachable", sceneId: scene.id, message: "Aucun chemin ne mène à cette scène." });
    }
    if (!hasSceneOrEndingExit(scene)) {
      issues.push({ kind: "no-exit", sceneId: scene.id, message: "Cette scène n'a pas de suite." });
    }
    if (!finishing.has(scene.id) && !unreachable.has(scene.id)) {
      issues.push({ kind: "no-ending", sceneId: scene.id, message: "Aucune fin n'est atteignable depuis cette scène." });
    }

    for (const node of Object.values(scene.nodes)) {
      const nodeConditions = node.type === "choice"
        ? node.choices.flatMap((c) => [{ id: c.id, conditions: c.conditions ?? [] }])
        : node.type === "branch"
          ? node.branches.map((b, i) => ({ id: b.id ?? `b${i}`, conditions: b.conditions }))
          : node.type === "dialogue"
            ? (node.variants ?? []).map((v, i) => ({ id: `v${i}`, conditions: v.conditions }))
            : [];
      for (const item of nodeConditions) {
        if (item.conditions.length && conditionsContradict(item.conditions)) {
          issues.push({
            kind: "contradictory",
            sceneId: scene.id,
            nodeId: node.id,
            choiceId: node.type === "choice" ? item.id : undefined,
            message: node.type === "choice"
              ? `Les conditions du choix « ${scene.nodes[node.id]?.type === "choice" ? node.choices.find((c) => c.id === item.id)?.label || "sans texte" : ""} » se contredisent.`
              : "Des conditions se contredisent et ne pourront jamais être vraies.",
          });
        }
      }
      if (node.type === "choice") {
        for (const choice of node.choices) {
          if (targetKind(choice.next, scene, script) === "broken") {
            issues.push({
              kind: "choice-no-next",
              sceneId: scene.id,
              nodeId: node.id,
              choiceId: choice.id,
              message: `Le choix « ${choice.label || "sans texte"} » n'est relié à aucune suite.`,
            });
          }
        }
      }
    }
  }
  return issues;
}

function layoutNodes(script: ChapterScript, issueMap: Map<Id, GraphIssueKind[]>): SceneGraphNode[] {
  const order = sceneOrder(script);
  const dist = new Map<Id, number>();
  const queue = [script.startSceneId];
  dist.set(script.startSceneId, 0);
  while (queue.length) {
    const id = queue.shift()!;
    const depth = dist.get(id)!;
    const scene = script.scenes[id];
    if (!scene) continue;
    for (const next of outgoingSceneIds(scene)) {
      if (!Object.hasOwn(script.scenes, next) || dist.has(next)) continue;
      dist.set(next, depth + 1);
      queue.push(next);
    }
  }

  const layers: Id[][] = [];
  const stranded: Id[] = [];
  for (const id of order) {
    const depth = dist.get(id);
    if (depth === undefined) {
      stranded.push(id);
      continue;
    }
    (layers[depth] ??= []).push(id);
  }
  if (stranded.length) layers.push(stranded);

  const colWidth = BOX_W + COL_GAP;
  const nodes: SceneGraphNode[] = [];
  layers.forEach((layer, col) => {
    layer.forEach((id, row) => {
      const scene = script.scenes[id];
      nodes.push({
        id,
        title: scene.title || "Sans titre",
        x: PAD + col * colWidth,
        y: PAD + row * (BOX_H + ROW_GAP),
        width: BOX_W,
        height: BOX_H,
        isStart: id === script.startSceneId,
        issues: issueMap.get(id) ?? [],
      });
    });
  });
  return nodes;
}

function edgeLabel(target: Target, script: ChapterScript, endings: Map<Id, string>): { to: Id | null; toKind: SceneGraphEdge["toKind"]; label: string } {
  if (typeof target === "string") return { to: null, toKind: "broken", label: "Bloc manquant" };
  if ("endingId" in target) return { to: null, toKind: "ending", label: endings.get(target.endingId) ?? "Fin" };
  if (!Object.hasOwn(script.scenes, target.sceneId)) return { to: null, toKind: "broken", label: "Scène manquante" };
  return { to: target.sceneId, toKind: "scene", label: script.scenes[target.sceneId].title || "Scène" };
}

function collectEdges(script: ChapterScript, endings: Map<Id, string>): SceneGraphEdge[] {
  const edges: SceneGraphEdge[] = [];
  for (const scene of Object.values(script.scenes)) {
    for (const node of Object.values(scene.nodes)) {
      const hops = node.type === "choice"
        ? node.choices.map((c) => ({ target: c.next, label: c.label, important: c.important, broken: targetKind(c.next, scene, script) === "broken" }))
        : node.type === "branch"
          ? [...node.branches.map((b) => ({ target: b.next, label: "", important: false, broken: false })), { target: node.fallback, label: "sinon", important: false, broken: false }]
          : node.type === "dialogue"
            ? [{ target: node.next, label: "", important: false, broken: false }]
            : [];
      for (const hop of hops) {
        if (typeof hop.target === "string") continue;
        const dest = edgeLabel(hop.target, script, endings);
        edges.push({
          from: scene.id,
          to: dest.to,
          toKind: hop.broken ? "broken" : dest.toKind,
          label: hop.label || dest.label,
          important: hop.important,
          issue: hop.broken ? "choice-no-next" : undefined,
        });
      }
    }
  }
  return edges;
}

/** Graphe des scènes d'un chapitre, avec diagnostics d'écriture. */
export function buildSceneGraph(script: ChapterScript, endingTitles: readonly { id: Id; title: string }[] = []): SceneGraph {
  const issues = collectIssues(script);
  const issueMap = new Map<Id, GraphIssueKind[]>();
  for (const issue of issues) {
    const list = issueMap.get(issue.sceneId) ?? [];
    if (!list.includes(issue.kind)) list.push(issue.kind);
    issueMap.set(issue.sceneId, list);
  }
  const nodes = layoutNodes(script, issueMap);
  const endings = new Map(endingTitles.map((e) => [e.id, e.title]));
  const edges = collectEdges(script, endings);
  const width = nodes.reduce((w, n) => Math.max(w, n.x + n.width), 0) + PAD;
  const height = nodes.reduce((h, n) => Math.max(h, n.y + n.height), 0) + PAD;
  return { width: Math.max(width, 320), height: Math.max(height, 120), nodes, edges, issues };
}

export const graphIssueLabels: Record<GraphIssueKind, string> = {
  "no-exit": "Sans sortie",
  "choice-no-next": "Choix sans suite",
  unreachable: "Inaccessible",
  contradictory: "Conditions contradictoires",
  "no-ending": "Sans fin",
};
