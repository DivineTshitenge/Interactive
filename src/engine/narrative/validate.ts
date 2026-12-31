import type { Id } from "@/domain/common";
import { findVariable } from "@/engine/memory";
import { resolveRelationshipStat } from "@/engine/relationships";
import { findStat, type StatDefinition } from "@/engine/stats";
import type { ChapterScript, Condition, Effect, Scene, Stage, StoryNarrative, StoryNode, Target } from "./types";

const has = (record: object, key: string) => Object.hasOwn(record, key);

function targetsOf(node: StoryNode): Target[] {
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

function effectsOf(node: StoryNode): Effect[] {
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

function stageConditions(stage?: Stage): Condition[] {
  if (!stage) return [];
  return [
    ...(stage.variants ?? []).flatMap((v) => v.conditions),
    ...stage.characters.flatMap((c) => (c.variants ?? []).flatMap((v) => v.conditions)),
  ];
}

function nodeConditions(node: StoryNode): Condition[] {
  const staged = stageConditions(node.stage);
  const variants = node.type === "dialogue" ? (node.variants ?? []).flatMap((v) => v.conditions) : [];
  if (node.type === "choice") return [...staged, ...variants, ...node.choices.flatMap((c) => c.conditions ?? [])];
  if (node.type === "branch") return [...staged, ...variants, ...node.branches.flatMap((b) => b.conditions)];
  return [...staged, ...variants];
}

/**
 * Liste les incohérences d'un scénario : liens cassés, références inconnues,
 * impasses. `characterIds` restreint les personnages à ceux de l'histoire.
 */
export function validateNarrative(narrative: StoryNarrative, characterIds?: readonly Id[]): string[] {
  const errors: string[] = [];
  const fail = (where: string, message: string) => errors.push(`${narrative.storyId}/${where} : ${message}`);

  const unique = (where: string, ids: Id[]) => {
    const seen = new Set<Id>();
    for (const id of ids) {
      if (seen.has(id)) fail(where, `identifiant en double « ${id} »`);
      seen.add(id);
    }
    return seen;
  };

  const checkStats = (where: string, defs: StatDefinition[]) => {
    unique(where, defs.map((d) => d.id));
    for (const d of defs) if (!(d.min < d.max && d.initial >= d.min && d.initial <= d.max)) fail(where, `bornes invalides pour « ${d.id} »`);
  };
  checkStats("stats", narrative.stats);
  checkStats("relationshipStats", narrative.relationshipStats);

  const variableIds = unique("variables", (narrative.variables ?? []).map((v) => v.id));
  for (const variable of narrative.variables ?? []) {
    if (findStat(narrative.stats, variable.id)) fail("variables", `« ${variable.id} » entre en collision avec une statistique`);
    if (variable.kind === "number") {
      if (typeof variable.initial !== "number" || !Number.isFinite(variable.initial)) fail("variables", `valeur initiale invalide pour « ${variable.id} »`);
      if (variable.min !== undefined && variable.max !== undefined && !(variable.min < variable.max)) fail("variables", `bornes invalides pour « ${variable.id} »`);
      if (typeof variable.initial === "number" && variable.min !== undefined && variable.initial < variable.min) fail("variables", `valeur initiale hors bornes pour « ${variable.id} »`);
      if (typeof variable.initial === "number" && variable.max !== undefined && variable.initial > variable.max) fail("variables", `valeur initiale hors bornes pour « ${variable.id} »`);
    } else if (variable.min !== undefined || variable.max !== undefined) {
      fail("variables", `bornes réservées aux nombres pour « ${variable.id} »`);
    }
    if (variable.kind === "boolean" && typeof variable.initial !== "boolean") fail("variables", `valeur initiale invalide pour « ${variable.id} »`);
    if (variable.kind === "text" && typeof variable.initial !== "string") fail("variables", `valeur initiale invalide pour « ${variable.id} »`);
  }
  const eventIds = unique("events", (narrative.events ?? []).map((e) => e.id));
  const factIds = unique("facts", (narrative.facts ?? []).map((f) => f.id));

  const endingIds = unique("endings", narrative.endings.map((e) => e.id));
  unique("chapters", narrative.chapters.map((c) => c.chapterId));
  const allScenes = narrative.chapters.flatMap((c) => Object.values(c.scenes));
  const sceneIds = unique("scenes", allScenes.map((s) => s.id));
  const pathIds = new Set<Id>();
  const reachedEndings = new Set<Id>();
  for (const scene of allScenes) {
    if (scene.pathId) pathIds.add(scene.pathId);
    for (const node of Object.values(scene.nodes)) {
      if (node.type === "choice") node.choices.forEach((c) => c.pathId && pathIds.add(c.pathId));
    }
  }

  const checkCharacter = (where: string, id: Id) => {
    if (characterIds && !characterIds.includes(id)) fail(where, `personnage inconnu « ${id} »`);
  };
  const checkRelation = (where: string, characterId: Id, stat?: Id) => {
    checkCharacter(where, characterId);
    if (!resolveRelationshipStat(narrative.relationshipStats, stat)) fail(where, `relation inconnue « ${stat ?? ""} »`);
  };
  const checkEnding = (where: string, id: Id) => {
    reachedEndings.add(id);
    if (!endingIds.has(id)) fail(where, `fin inconnue « ${id} »`);
  };
  const checkStage = (where: string, stage?: Stage) => stage?.characters.forEach((c) => checkCharacter(where, c.characterId));

  for (const [characterId, values] of Object.entries(narrative.initialRelationships ?? {})) {
    checkCharacter("initialRelationships", characterId);
    Object.keys(values).forEach((stat) => checkRelation("initialRelationships", characterId, stat));
  }

  const checkCondition = (where: string, chapter: ChapterScript, c: Condition): void => {
    switch (c.type) {
      case "relationship":
        return checkRelation(where, c.characterId, c.stat);
      case "stat":
        if (!findStat(narrative.stats, c.stat)) fail(where, `statistique inconnue « ${c.stat} »`);
        return;
      case "scene_unlocked":
      case "scene_visited":
        if (!sceneIds.has(c.sceneId)) fail(where, `scène inconnue « ${c.sceneId} »`);
        return;
      case "path_closed":
        if (!pathIds.has(c.pathId)) fail(where, `possibilité inconnue « ${c.pathId} »`);
        return;
      case "choice_made": {
        const source = c.chapterId ? narrative.chapters.find((ch) => ch.chapterId === c.chapterId) : chapter;
        const found = Object.values(source?.scenes ?? {}).some((s) => {
          const node = has(s.nodes, c.nodeId) ? s.nodes[c.nodeId] : undefined;
          return node?.type === "choice" && node.choices.some((choice) => choice.id === c.choiceId);
        });
        if (!found) fail(where, `choix inconnu « ${c.nodeId}/${c.choiceId} »`);
        return;
      }
      case "variable":
        if (c.characterId) return checkRelation(where, c.characterId, c.variable);
        if (!variableIds.has(c.variable) && !findStat(narrative.stats, c.variable)) fail(where, `variable inconnue « ${c.variable} »`);
        return;
      case "event_occurred":
        if (!eventIds.has(c.eventId)) fail(where, `événement inconnu « ${c.eventId} »`);
        return;
      case "knows":
        checkCharacter(where, c.characterId);
        if (!factIds.has(c.factId)) fail(where, `fait inconnu « ${c.factId} »`);
        return;
      case "any":
        return c.conditions.forEach((sub) => checkCondition(where, chapter, sub));
      case "not":
        return checkCondition(where, chapter, c.condition);
    }
  };

  const checkEffect = (where: string, e: Effect) => {
    switch (e.type) {
      case "relationship":
        return checkRelation(where, e.characterId, e.stat);
      case "stat":
        if (!findStat(narrative.stats, e.stat)) fail(where, `statistique inconnue « ${e.stat} »`);
        if (e.delta === undefined && e.value === undefined) fail(where, `effet sans valeur pour « ${e.stat} »`);
        return;
      case "unlock_scene":
        if (!sceneIds.has(e.sceneId)) fail(where, `scène inconnue « ${e.sceneId} »`);
        return;
      case "close_path":
        if (!pathIds.has(e.pathId)) fail(where, `possibilité inconnue « ${e.pathId} »`);
        return;
      case "trigger_ending":
        return checkEnding(where, e.endingId);
      case "set_variable":
        if (!variableIds.has(e.variable)) fail(where, `variable inconnue « ${e.variable} »`);
        else {
          const definition = findVariable(narrative.variables, e.variable)!;
          if (e.delta !== undefined && definition.kind !== "number") fail(where, `variation réservée aux nombres pour « ${e.variable} »`);
          if (e.value === undefined && e.delta === undefined) fail(where, `effet sans valeur pour « ${e.variable} »`);
          if (e.value !== undefined && definition.kind === "number" && typeof e.value !== "number") fail(where, `valeur incompatible pour « ${e.variable} »`);
          if (e.value !== undefined && definition.kind === "boolean" && typeof e.value !== "boolean") fail(where, `valeur incompatible pour « ${e.variable} »`);
          if (e.value !== undefined && definition.kind === "text" && typeof e.value !== "string") fail(where, `valeur incompatible pour « ${e.variable} »`);
        }
        return;
      case "record_event":
        if (!eventIds.has(e.eventId)) fail(where, `événement inconnu « ${e.eventId} »`);
        return;
      case "grant_knowledge":
        checkCharacter(where, e.characterId);
        if (!factIds.has(e.factId)) fail(where, `fait inconnu « ${e.factId} »`);
        return;
    }
  };

  const checkTarget = (where: string, chapter: ChapterScript, scene: Scene, target: Target, guarded: boolean) => {
    if (typeof target === "string") {
      if (!has(scene.nodes, target)) fail(where, `nœud introuvable « ${target} »`);
    } else if ("endingId" in target) {
      checkEnding(where, target.endingId);
    } else if (!has(chapter.scenes, target.sceneId)) {
      fail(where, `scène introuvable « ${target.sceneId} » dans ce chapitre`);
    } else {
      const dest = chapter.scenes[target.sceneId];
      if (target.nodeId !== undefined && !has(dest.nodes, target.nodeId)) fail(where, `nœud introuvable « ${target.nodeId} »`);
      if (!guarded && (dest.locked || dest.pathId) && !dest.fallbackSceneId) fail(where, `la scène « ${dest.id} » peut être inaccessible et n'a pas de repli`);
    }
  };

  for (const chapter of narrative.chapters) {
    if (chapter.storyId !== narrative.storyId) fail(chapter.chapterId, `appartient à une autre histoire « ${chapter.storyId} »`);
    if (!has(chapter.scenes, chapter.startSceneId)) fail(chapter.chapterId, `scène de départ introuvable « ${chapter.startSceneId} »`);
    else if (chapter.scenes[chapter.startSceneId].locked && !chapter.scenes[chapter.startSceneId].fallbackSceneId) {
      fail(chapter.chapterId, "la scène de départ est verrouillée sans repli");
    }
    // Les conditions `choice_made` repèrent un nœud de choix dans tout le chapitre.
    unique(chapter.chapterId, Object.values(chapter.scenes).flatMap((s) => Object.values(s.nodes).filter((n) => n.type === "choice").map((n) => n.id)));

    for (const [sceneKey, scene] of Object.entries(chapter.scenes)) {
      const at = `${chapter.chapterId}/${sceneKey}`;
      if (sceneKey !== scene.id) fail(at, `clé différente de l'identifiant « ${scene.id} »`);
      if (!has(scene.nodes, scene.startNodeId)) fail(at, `nœud de départ introuvable « ${scene.startNodeId} »`);
      if (scene.fallbackSceneId && !has(chapter.scenes, scene.fallbackSceneId)) fail(at, `repli introuvable « ${scene.fallbackSceneId} »`);
      checkStage(at, scene.stage);
      scene.effects?.forEach((e) => checkEffect(at, e));
      stageConditions(scene.stage).forEach((c) => checkCondition(at, chapter, c));

      for (const [nodeKey, node] of Object.entries(scene.nodes)) {
        const where = `${at}/${nodeKey}`;
        if (nodeKey !== node.id) fail(where, `clé différente de l'identifiant « ${node.id} »`);
        checkStage(where, node.stage);
        effectsOf(node).forEach((e) => checkEffect(where, e));
        nodeConditions(node).forEach((c) => checkCondition(where, chapter, c));

        if (node.type === "dialogue" && node.speakerId) checkCharacter(where, node.speakerId);
        if (node.type === "dialogue") node.variants?.forEach((v) => { if (v.speakerId) checkCharacter(where, v.speakerId); });
        if (node.type === "end" && node.endingId) checkEnding(where, node.endingId);
        if (node.type === "choice") {
          unique(where, node.choices.map((c) => c.id));
          node.choices.forEach((c) => {
            checkTarget(where, chapter, scene, c.next, true);
          });
          if (node.fallback !== undefined) checkTarget(where, chapter, scene, node.fallback, false);
          else if (!node.choices.some((c) => !c.conditions?.length && !c.pathId && !c.cost && (typeof c.next === "string" || "endingId" in c.next || isAlwaysOpen(chapter, c.next.sceneId)))) {
            fail(where, "aucun choix toujours disponible et aucun repli");
          }
        } else {
          targetsOf(node).forEach((t) => checkTarget(where, chapter, scene, t, false));
        }
      }
    }
  }

  for (const id of endingIds) if (!reachedEndings.has(id)) fail("endings", `fin inaccessible « ${id} »`);
  return errors;
}

function isAlwaysOpen(chapter: ChapterScript, sceneId: Id): boolean {
  const scene = has(chapter.scenes, sceneId) ? chapter.scenes[sceneId] : undefined;
  return !scene || Boolean(scene.fallbackSceneId) || (!scene.locked && !scene.pathId);
}
