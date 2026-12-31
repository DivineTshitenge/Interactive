import type { Id } from "@/domain/common";
import type { ChapterScript, Choice, Condition, Effect, Scene, Stage, StoryNode, Target } from "@/engine/narrative/types";

/**
 * Opérations d'édition sur le format `ChapterScript` du moteur narratif.
 * Chaque fonction renvoie une nouvelle valeur et conserve les champs qu'elle ne modifie pas.
 */

export type NodeType = StoryNode["type"];

function newId(prefix: string): Id {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return `${prefix}-${Array.from(bytes, (b) => (b % 36).toString(36)).join("")}`;
}

export function move<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  if (from < 0 || to < 0 || from >= next.length || to >= next.length) return next;
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

// --- Parcours ---------------------------------------------------------------

export function targetsOf(node: StoryNode): Target[] {
  switch (node.type) {
    case "dialogue":
      return [node.next];
    case "choice":
      return [...node.choices.map((c) => c.next), ...(node.fallback !== undefined ? [node.fallback] : [])];
    case "branch":
      return [...node.branches.map((b) => b.next), node.fallback];
    case "end":
      return [];
  }
}

export function effectsOf(node: StoryNode): Effect[] {
  switch (node.type) {
    case "dialogue":
    case "end":
      return node.effects ?? [];
    case "choice":
      return node.choices.flatMap((c) => c.effects ?? []);
    case "branch":
      return node.branches.flatMap((b) => b.effects ?? []);
  }
}

export function flattenConditions(conditions: readonly Condition[]): Condition[] {
  return conditions.flatMap((c) => (c.type === "any" ? [c, ...flattenConditions(c.conditions)] : c.type === "not" ? [c, ...flattenConditions([c.condition])] : [c]));
}

function stageConditions(stage?: Stage): Condition[] {
  if (!stage) return [];
  return [
    ...(stage.variants ?? []).flatMap((v) => v.conditions),
    ...stage.characters.flatMap((c) => (c.variants ?? []).flatMap((v) => v.conditions)),
  ];
}

export function conditionsOf(node: StoryNode): Condition[] {
  const extra = [...stageConditions(node.stage), ...(node.type === "dialogue" ? (node.variants ?? []).flatMap((v) => v.conditions) : [])];
  if (node.type === "choice") return flattenConditions([...node.choices.flatMap((c) => c.conditions ?? []), ...extra]);
  if (node.type === "branch") return flattenConditions([...node.branches.flatMap((b) => b.conditions), ...extra]);
  return flattenConditions(extra);
}

export function mapTargets(node: StoryNode, fn: (t: Target) => Target): StoryNode {
  switch (node.type) {
    case "dialogue":
      return { ...node, next: fn(node.next) };
    case "choice":
      return { ...node, choices: node.choices.map((c) => ({ ...c, next: fn(c.next) })), ...(node.fallback !== undefined ? { fallback: fn(node.fallback) } : {}) };
    case "branch":
      return { ...node, branches: node.branches.map((b) => ({ ...b, next: fn(b.next) })), fallback: fn(node.fallback) };
    case "end":
      return node;
  }
}

const allScenes = (scripts: readonly ChapterScript[]) => scripts.flatMap((s) => Object.values(s.scenes));
const sceneEffects = (scene: Scene) => [...(scene.effects ?? []), ...Object.values(scene.nodes).flatMap(effectsOf)];
const sceneConditions = (scene: Scene) => [...stageConditions(scene.stage), ...Object.values(scene.nodes).flatMap(conditionsOf)];

export function collectFlags(scripts: readonly ChapterScript[]): string[] {
  const found = new Set<string>();
  for (const scene of allScenes(scripts)) {
    for (const e of sceneEffects(scene)) if (e.type === "set_flag" && e.flag) found.add(e.flag);
    for (const c of sceneConditions(scene)) if (c.type === "flag" && c.flag) found.add(c.flag);
  }
  return [...found];
}

export function collectVariables(scripts: readonly ChapterScript[]): Id[] {
  const found = new Set<Id>();
  for (const scene of allScenes(scripts)) {
    for (const e of sceneEffects(scene)) if (e.type === "set_variable" && e.variable) found.add(e.variable);
    for (const c of sceneConditions(scene)) if (c.type === "variable" && c.variable && !c.characterId) found.add(c.variable);
  }
  return [...found];
}

export function collectEvents(scripts: readonly ChapterScript[]): Id[] {
  const found = new Set<Id>();
  for (const scene of allScenes(scripts)) {
    for (const e of sceneEffects(scene)) if (e.type === "record_event" && e.eventId) found.add(e.eventId);
    for (const c of sceneConditions(scene)) if (c.type === "event_occurred" && c.eventId) found.add(c.eventId);
  }
  return [...found];
}

export function collectFacts(scripts: readonly ChapterScript[]): Id[] {
  const found = new Set<Id>();
  for (const scene of allScenes(scripts)) {
    for (const e of sceneEffects(scene)) if (e.type === "grant_knowledge" && e.factId) found.add(e.factId);
    for (const c of sceneConditions(scene)) if (c.type === "knows" && c.factId) found.add(c.factId);
  }
  return [...found];
}

export function collectPaths(scripts: readonly ChapterScript[]): Id[] {
  const found = new Set<Id>();
  for (const scene of allScenes(scripts)) {
    if (scene.pathId) found.add(scene.pathId);
    for (const node of Object.values(scene.nodes)) {
      if (node.type === "choice") for (const c of node.choices) if (c.pathId) found.add(c.pathId);
    }
  }
  return [...found];
}

export function reachedEndings(scripts: readonly ChapterScript[]): Set<Id> {
  const found = new Set<Id>();
  for (const scene of allScenes(scripts)) {
    for (const e of sceneEffects(scene)) if (e.type === "trigger_ending") found.add(e.endingId);
    for (const node of Object.values(scene.nodes)) {
      if (node.type === "end" && node.endingId) found.add(node.endingId);
      for (const t of targetsOf(node)) if (typeof t === "object" && "endingId" in t) found.add(t.endingId);
    }
  }
  return found;
}

export type Reference = { kind: "character" | "stat" | "relation" | "flag" | "ending" | "scene" | "variable" | "event" | "fact"; id: Id };

function sceneUses(scene: Scene, ref: Reference): boolean {
  const { kind, id } = ref;
  const nodes = Object.values(scene.nodes);
  const onStage = (stage?: Stage) => !!stage?.characters.some((c) => c.characterId === id);
  if (kind === "character" && (onStage(scene.stage) || nodes.some((n) => onStage(n.stage) || (n.type === "dialogue" && n.speakerId === id)))) return true;
  if (kind === "ending" && nodes.some((n) => (n.type === "end" && n.endingId === id) || targetsOf(n).some((t) => typeof t === "object" && "endingId" in t && t.endingId === id))) return true;
  if (kind === "scene" && (scene.fallbackSceneId === id || nodes.some((n) => targetsOf(n).some((t) => typeof t === "object" && "sceneId" in t && t.sceneId === id)))) return true;
  for (const r of [...sceneEffects(scene), ...sceneConditions(scene)]) {
    if (kind === "character" && (r.type === "relationship" || r.type === "grant_knowledge" || r.type === "knows") && r.characterId === id) return true;
    if (kind === "relation" && r.type === "relationship" && r.stat === id) return true;
    if (kind === "stat" && r.type === "stat" && r.stat === id) return true;
    if (kind === "flag" && (r.type === "flag" || r.type === "set_flag") && r.flag === id) return true;
    if (kind === "variable" && ((r.type === "variable" && !r.characterId) || r.type === "set_variable") && r.variable === id) return true;
    if (kind === "event" && (r.type === "event_occurred" || r.type === "record_event") && r.eventId === id) return true;
    if (kind === "fact" && (r.type === "knows" || r.type === "grant_knowledge") && r.factId === id) return true;
    if (kind === "ending" && r.type === "trigger_ending" && r.endingId === id) return true;
    if (kind === "scene" && (r.type === "unlock_scene" || r.type === "scene_unlocked" || r.type === "scene_visited") && r.sceneId === id) return true;
  }
  return false;
}

/** Scènes qui font référence à un élément. */
export function findUsages(scripts: readonly ChapterScript[], ref: Reference): Scene[] {
  return allScenes(scripts).filter((s) => !(ref.kind === "scene" && s.id === ref.id) && sceneUses(s, ref));
}

// --- Ordre ------------------------------------------------------------------

function completeOrder(order: readonly Id[] | undefined, record: Record<Id, unknown>, fallback: () => Id[]): Id[] {
  const listed = [...new Set(order ?? fallback())].filter((id) => Object.hasOwn(record, id));
  const seen = new Set(listed);
  return [...listed, ...Object.keys(record).filter((id) => !seen.has(id))];
}

/** Parcours en profondeur depuis le départ, pour les scénarios sans ordre explicite. */
function walk<T>(start: Id, record: Record<Id, T>, next: (item: T) => Id[]): Id[] {
  const order: Id[] = [];
  const seen = new Set<Id>();
  const visit = (id: Id) => {
    if (seen.has(id) || !Object.hasOwn(record, id)) return;
    seen.add(id);
    order.push(id);
    next(record[id]).forEach(visit);
  };
  visit(start);
  return order;
}

export function nodeOrder(scene: Scene): Id[] {
  return completeOrder(scene.nodeOrder, scene.nodes, () => walk(scene.startNodeId, scene.nodes, (n) => targetsOf(n).filter((t): t is Id => typeof t === "string")));
}

export function sceneOrder(script: ChapterScript): Id[] {
  return completeOrder(script.sceneOrder, script.scenes, () =>
    walk(script.startSceneId, script.scenes, (s) =>
      nodeOrder(s).flatMap((id) => targetsOf(s.nodes[id])).flatMap((t) => (typeof t === "object" && "sceneId" in t ? [t.sceneId] : [])),
    ),
  );
}

export const orderedScenes = (script: ChapterScript) => sceneOrder(script).map((id) => script.scenes[id]);
export const orderedNodes = (scene: Scene) => nodeOrder(scene).map((id) => scene.nodes[id]);

/** Fige l'ordre, car `jsonb` ne conserve pas l'ordre des clés. */
export function withOrder(script: ChapterScript): ChapterScript {
  return {
    ...script,
    sceneOrder: sceneOrder(script),
    scenes: Object.fromEntries(Object.values(script.scenes).map((s) => [s.id, { ...s, nodeOrder: nodeOrder(s) }])),
  };
}

// --- Création ---------------------------------------------------------------

export function createChoice(next: Target, label = ""): Choice {
  return { id: newId("c"), label, next };
}

export function createNode(type: NodeType, next: Target): StoryNode {
  const id = newId("n");
  switch (type) {
    case "dialogue":
      return { id, type, kind: "narration", speakerId: null, text: "", next };
    case "choice":
      return { id, type, prompt: "", choices: [createChoice(next), createChoice(next)] };
    case "branch":
      return { id, type, branches: [{ id: newId("b"), conditions: [], next }], fallback: next };
    case "end":
      return { id, type };
  }
}

export function createScene(title: string, background = ""): Scene {
  const end = createNode("end", "");
  const first = createNode("dialogue", end.id);
  return { id: newId("s"), title, startNodeId: first.id, stage: { background, characters: [] }, nodes: { [first.id]: first, [end.id]: end }, nodeOrder: [first.id, end.id] };
}

export function createScript(storyId: Id, chapterId: Id, background = ""): ChapterScript {
  const scene = createScene("Scène 1", background);
  return { storyId, chapterId, startSceneId: scene.id, scenes: { [scene.id]: scene }, sceneOrder: [scene.id] };
}

// --- Scènes -----------------------------------------------------------------

const isChapterEnd = (node: StoryNode | undefined) => node?.type === "end" && !node.endingId && !node.title && !node.text && !node.effects?.length && !node.stage;

/** Remplace la fin de chapitre automatique d'une scène par un lien vers une autre scène. */
function linkScene(scene: Scene, targetId: Id): Scene | null {
  const order = nodeOrder(scene);
  const last = scene.nodes[order[order.length - 1]];
  if (!isChapterEnd(last) || scene.startNodeId === last.id) return null;
  const nodes = { ...scene.nodes };
  delete nodes[last.id];
  for (const id of Object.keys(nodes)) nodes[id] = mapTargets(nodes[id], (t) => (t === last.id ? { sceneId: targetId } : t));
  return { ...scene, nodes, nodeOrder: order.slice(0, -1) };
}

/** Ajoute une scène en fin de chapitre et l'enchaîne à la précédente si celle-ci se terminait simplement. */
export function addScene(script: ChapterScript, title?: string): { script: ChapterScript; sceneId: Id } {
  const order = sceneOrder(script);
  const previous = script.scenes[order[order.length - 1]];
  const scene = createScene(title ?? `Scène ${order.length + 1}`, previous?.stage?.background ?? "");
  const scenes = { ...script.scenes, [scene.id]: scene };
  const linked = previous && linkScene(previous, scene.id);
  if (linked) scenes[linked.id] = linked;
  return { script: { ...script, scenes, sceneOrder: [...order, scene.id], startSceneId: script.startSceneId || scene.id }, sceneId: scene.id };
}

export function updateScene(script: ChapterScript, scene: Scene): ChapterScript {
  return { ...script, scenes: { ...script.scenes, [scene.id]: scene } };
}

/** Vrai si le chapitre se lit de la première à la dernière scène, sans détour. */
export function isLinear(script: ChapterScript): boolean {
  const order = sceneOrder(script);
  if (order[0] !== script.startSceneId) return false;
  return order.every((id, i) => {
    const exits = Object.values(script.scenes[id].nodes).flatMap(targetsOf).flatMap((t) => (typeof t === "object" && "sceneId" in t ? [t] : []));
    if (i === order.length - 1) return exits.length === 0;
    return exits.length > 0 && exits.every((t) => t.sceneId === order[i + 1] && t.nodeId === undefined);
  });
}

/**
 * Déplace une scène. Dans un chapitre linéaire, les enchaînements suivent le nouvel ordre ;
 * dans un chapitre à embranchements, seul l'ordre d'affichage change.
 */
export function moveScene(script: ChapterScript, from: number, to: number): ChapterScript {
  const before = sceneOrder(script);
  const after = move(before, from, to);
  if (from === to || !isLinear(script)) return { ...script, sceneOrder: after };

  const scenes = { ...script.scenes };
  const oldLast = scenes[before[before.length - 1]];
  const newLastId = after[after.length - 1];
  let exit: Target | null = null;

  if (oldLast.id !== newLastId) {
    const oldOrder = nodeOrder(oldLast);
    const closing = oldLast.nodes[oldOrder[oldOrder.length - 1]];
    const closingExit = closing.type === "end" ? closing : null;
    const shared = Object.values(oldLast.nodes).flatMap(targetsOf).filter((t) => typeof t === "object");
    if (closingExit && oldLast.startNodeId !== closing.id) {
      const nodes = { ...oldLast.nodes };
      delete nodes[closing.id];
      for (const id of Object.keys(nodes)) nodes[id] = mapTargets(nodes[id], (t) => (t === closing.id ? { sceneId: newLastId } : t));
      scenes[oldLast.id] = { ...oldLast, nodes, nodeOrder: oldOrder.slice(0, -1) };
      const target = scenes[newLastId];
      scenes[newLastId] = { ...target, nodes: { ...target.nodes, [closing.id]: closing }, nodeOrder: [...nodeOrder(target), closing.id] };
      exit = closing.id;
    } else if (!closingExit && shared.length > 0 && shared.every((t) => JSON.stringify(t) === JSON.stringify(shared[0]))) {
      exit = shared[0];
      const nodes = Object.fromEntries(Object.values(oldLast.nodes).map((n) => [n.id, mapTargets(n, (t) => (typeof t === "object" ? { sceneId: newLastId } : t))]));
      scenes[oldLast.id] = { ...oldLast, nodes };
    } else {
      return { ...script, sceneOrder: after };
    }
  }

  after.forEach((id, i) => {
    const next: Target | null = i < after.length - 1 ? { sceneId: after[i + 1] } : exit;
    if (next === null) return;
    const scene = scenes[id];
    scenes[id] = { ...scene, nodes: Object.fromEntries(Object.values(scene.nodes).map((n) => [n.id, mapTargets(n, (t) => (typeof t === "object" && "sceneId" in t ? next : t))])) };
  });
  return { ...script, scenes, sceneOrder: after, startSceneId: after[0] };
}

/** Duplique une scène, avec de nouveaux identifiants, et la place juste après l'originale. */
export function duplicateScene(script: ChapterScript, sceneId: Id): { script: ChapterScript; sceneId: Id } {
  const source = script.scenes[sceneId];
  const ids = new Map<Id, Id>();
  for (const id of Object.keys(source.nodes)) ids.set(id, newId("n"));
  const remap = (t: Target): Target => (typeof t === "string" ? (ids.get(t) ?? t) : t);
  const nodes = Object.fromEntries(Object.values(source.nodes).map((node) => {
    const copy = mapTargets(structuredClone(node), remap);
    return [ids.get(node.id)!, { ...copy, id: ids.get(node.id)! }];
  }));
  const copy: Scene = {
    ...structuredClone(source),
    id: newId("s"),
    title: `${source.title || "Scène"} (copie)`,
    startNodeId: ids.get(source.startNodeId) ?? source.startNodeId,
    nodes,
    nodeOrder: nodeOrder(source).map((id) => ids.get(id)!),
  };
  const order = sceneOrder(script);
  const at = order.indexOf(sceneId);
  const sceneOrderNext = [...order];
  sceneOrderNext.splice(at + 1, 0, copy.id);
  return { script: { ...script, scenes: { ...script.scenes, [copy.id]: copy }, sceneOrder: sceneOrderNext }, sceneId: copy.id };
}

/** Relie la fin simple d'une scène à une autre scène du chapitre. */
export function linkScenes(script: ChapterScript, fromId: Id, toId: Id): ChapterScript {
  const linked = linkScene(script.scenes[fromId], toId);
  return linked ? updateScene(script, linked) : script;
}

/** Signale les scènes sans suite, les choix sans destination et les liens cassés. */
export function sceneIssues(script: ChapterScript): { sceneId: Id; message: string }[] {
  const issues: { sceneId: Id; message: string }[] = [];
  for (const scene of Object.values(script.scenes)) {
    const nodes = Object.values(scene.nodes);
    const exits = nodes.flatMap(targetsOf);
    const hasEnd = nodes.some((n) => n.type === "end");
    const leaves = exits.some((t) => typeof t === "object" && ("sceneId" in t || "endingId" in t));
    if (!hasEnd && !leaves) issues.push({ sceneId: scene.id, message: "Cette scène n'a pas de suite." });
    for (const node of nodes) {
      if (node.type === "choice") {
        for (const choice of node.choices) {
          if (!choice.label.trim()) issues.push({ sceneId: scene.id, message: "Un choix n'a pas de texte." });
          if (typeof choice.next === "string" && !Object.hasOwn(scene.nodes, choice.next)) issues.push({ sceneId: scene.id, message: `Le choix « ${choice.label || "sans texte"} » n'est relié à aucune suite.` });
          if (typeof choice.next === "object" && "sceneId" in choice.next && !Object.hasOwn(script.scenes, choice.next.sceneId)) issues.push({ sceneId: scene.id, message: `Le choix « ${choice.label || "sans texte"} » mène à une scène introuvable.` });
        }
      }
      for (const t of targetsOf(node)) {
        if (typeof t === "string" && !Object.hasOwn(scene.nodes, t)) issues.push({ sceneId: scene.id, message: "Un lien mène à un bloc introuvable." });
        if (typeof t === "object" && "sceneId" in t && !Object.hasOwn(script.scenes, t.sceneId)) issues.push({ sceneId: scene.id, message: "Un lien mène à une scène introuvable." });
      }
    }
  }
  return issues;
}

/** Supprime une scène. Les liens qui y menaient se terminent sur une fin de chapitre. */
export function removeScene(script: ChapterScript, sceneId: Id): ChapterScript {
  const order = sceneOrder(script).filter((id) => id !== sceneId);
  if (order.length === 0) return script;
  const scenes: Record<Id, Scene> = {};
  for (const id of order) {
    let scene = script.scenes[id];
    const points = (t: Target) => typeof t === "object" && "sceneId" in t && t.sceneId === sceneId;
    if (Object.values(scene.nodes).some((n) => targetsOf(n).some(points))) {
      const end = createNode("end", "");
      const nodes = Object.fromEntries(Object.values(scene.nodes).map((n) => [n.id, mapTargets(n, (t) => (points(t) ? end.id : t))]));
      scene = { ...scene, nodes: { ...nodes, [end.id]: end }, nodeOrder: [...nodeOrder(scene), end.id] };
    }
    if (scene.fallbackSceneId === sceneId) {
      scene = { ...scene };
      delete scene.fallbackSceneId;
    }
    scenes[id] = scene;
  }
  return { ...script, scenes, sceneOrder: order, startSceneId: script.startSceneId === sceneId ? order[0] : script.startSceneId };
}

// --- Nœuds ------------------------------------------------------------------

/** Destination par défaut d'un nœud : celle de son premier lien. */
export function exitOf(node: StoryNode): Target | undefined {
  return node.type === "branch" ? node.fallback : targetsOf(node)[0];
}

/**
 * Insère un nœud après `afterId` (ou en fin de scène). Le nœud précédent mène au nouveau,
 * qui reprend son ancienne destination.
 */
export function insertNode(scene: Scene, type: NodeType, afterId?: Id): { scene: Scene; nodeId: Id } {
  const order = nodeOrder(scene);
  const nodes = { ...scene.nodes };
  let anchor: StoryNode | undefined = afterId !== undefined ? nodes[afterId] : nodes[order[order.length - 1]];

  if (afterId === undefined && anchor?.type === "end" && type !== "end") {
    // En fin de scène, on insère juste avant la fin.
    const node = createNode(type, anchor.id);
    for (const id of order) nodes[id] = mapTargets(nodes[id], (t) => (t === anchor!.id ? node.id : t));
    nodes[node.id] = node;
    return {
      nodeId: node.id,
      scene: { ...scene, nodes, nodeOrder: [...order.slice(0, -1), node.id, anchor.id], startNodeId: scene.startNodeId === anchor.id ? node.id : scene.startNodeId },
    };
  }

  let index = anchor ? order.indexOf(anchor.id) + 1 : order.length;
  if (anchor?.type === "end") {
    index -= 1;
    anchor = undefined;
  }
  const exit = anchor ? exitOf(anchor) : undefined;
  let next: Target = exit ?? order[index] ?? "";
  const extra: Id[] = [];
  if (next === "" && type !== "end") {
    const end = createNode("end", "");
    nodes[end.id] = end;
    extra.push(end.id);
    next = end.id;
  }
  const node = createNode(type, next);
  nodes[node.id] = node;
  if (anchor && exit !== undefined) nodes[anchor.id] = mapTargets(anchor, (t) => (JSON.stringify(t) === JSON.stringify(exit) ? node.id : t));
  order.splice(index, 0, node.id, ...extra);
  const startNodeId = !anchor && order[0] === node.id ? node.id : scene.startNodeId;
  return { nodeId: node.id, scene: { ...scene, nodes, nodeOrder: order, startNodeId } };
}

export function updateNode(scene: Scene, node: StoryNode): Scene {
  return { ...scene, nodes: { ...scene.nodes, [node.id]: node } };
}

/** Supprime un nœud et redirige ses liens entrants vers sa propre destination. */
export function removeNode(scene: Scene, nodeId: Id): Scene {
  const order = nodeOrder(scene);
  const index = order.indexOf(nodeId);
  if (index < 0 || order.length === 1) return scene;
  const remaining = order.filter((id) => id !== nodeId);
  const exit = exitOf(scene.nodes[nodeId]);
  const replacement: Target = exit !== undefined && exit !== nodeId ? exit : (remaining[index] ?? remaining[index - 1]);
  const nodes: Record<Id, StoryNode> = {};
  for (const id of remaining) nodes[id] = mapTargets(scene.nodes[id], (t) => (t === nodeId ? replacement : t));
  const startNodeId = scene.startNodeId === nodeId ? (typeof replacement === "string" ? replacement : remaining[0]) : scene.startNodeId;
  return { ...scene, nodes, nodeOrder: remaining, startNodeId };
}

/**
 * Déplace un nœud dans la liste. Si les nœuds déplacés formaient une suite directe,
 * les liens sont réécrits pour suivre le nouvel ordre.
 */
export function moveNode(scene: Scene, from: number, to: number): Scene {
  const order = nodeOrder(scene);
  const moved = move(order, from, to);
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  const block = order.slice(lo, hi + 1);
  const plain = { ...scene, nodeOrder: moved };
  if (lo === hi || !block.every((id) => scene.nodes[id]?.type === "dialogue")) return plain;
  if (!block.slice(0, -1).every((id, i) => exitOf(scene.nodes[id]) === block[i + 1])) return plain;

  const exit = exitOf(scene.nodes[block[block.length - 1]])!;
  const reordered = moved.slice(lo, hi + 1);
  const nodes: Record<Id, StoryNode> = {};
  for (const id of order) {
    const i = reordered.indexOf(id);
    nodes[id] = i >= 0
      ? mapTargets(scene.nodes[id], () => reordered[i + 1] ?? exit)
      : mapTargets(scene.nodes[id], (t) => (t === block[0] ? reordered[0] : t));
  }
  return { ...scene, nodes, nodeOrder: moved, startNodeId: scene.startNodeId === block[0] ? reordered[0] : scene.startNodeId };
}

/** Nœuds qu'aucun chemin n'atteint depuis le début du chapitre. */
export function unreachableNodes(script: ChapterScript): Set<string> {
  const seen = new Set<string>();
  const key = (s: Id, n: Id) => `${s}/${n}`;
  const stack: [Id, Id][] = [];
  const push = (sceneId: Id, nodeId?: Id) => {
    const scene = Object.hasOwn(script.scenes, sceneId) ? script.scenes[sceneId] : undefined;
    if (!scene) return;
    stack.push([sceneId, nodeId ?? scene.startNodeId]);
    if (scene.fallbackSceneId && (scene.locked || scene.pathId)) {
      const fb = script.scenes[scene.fallbackSceneId];
      if (fb) stack.push([fb.id, fb.startNodeId]);
    }
  };
  push(script.startSceneId);
  while (stack.length) {
    const [s, n] = stack.pop()!;
    const node = Object.hasOwn(script.scenes[s].nodes, n) ? script.scenes[s].nodes[n] : undefined;
    if (!node || seen.has(key(s, n))) continue;
    seen.add(key(s, n));
    for (const t of targetsOf(node)) {
      if (typeof t === "string") stack.push([s, t]);
      else if ("sceneId" in t) push(t.sceneId, t.nodeId);
    }
  }
  const missing = new Set<string>();
  for (const scene of Object.values(script.scenes)) for (const id of Object.keys(scene.nodes)) if (!seen.has(key(scene.id, id))) missing.add(key(scene.id, id));
  return missing;
}
