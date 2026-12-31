import type { Id } from "@/domain/common";
import { hasEvent, isOnStage, knowsFact, readVariable, updateStoryVariable, withEvent, withKnowledge } from "@/engine/memory";
import { addUnique, isPathClosed, isSceneAccessible, targetSceneId } from "@/engine/narrative/scenes";
import type { Choice, ChoiceNode, Condition, Effect, GameState, StoryNarrative } from "@/engine/narrative/types";
import { adjustAffinity, getAffinity } from "@/engine/relationships";
import { findStat, getStat, inRange, updateStat } from "@/engine/stats";

export function evaluateCondition(condition: Condition, state: GameState, narrative: StoryNarrative): boolean {
  switch (condition.type) {
    case "flag":
      return (state.flags[condition.flag] ?? false) === condition.equals;
    case "relationship":
      return inRange(getAffinity(state.relationships, condition.characterId, condition.stat, narrative.relationshipStats), condition.min, condition.max);
    case "stat": {
      const definition = findStat(narrative.stats, condition.stat);
      return definition ? inRange(getStat(state.stats, definition), condition.min, condition.max) : false;
    }
    case "scene_unlocked":
      return state.unlockedScenes.includes(condition.sceneId) === (condition.equals ?? true);
    case "scene_visited":
      return state.visitedScenes.includes(condition.sceneId) === (condition.equals ?? true);
    case "path_closed":
      return isPathClosed(state, condition.pathId) === (condition.equals ?? true);
    case "choice_made": {
      const chapterId = condition.chapterId ?? state.chapterId;
      const made = state.history.some((h) => h.chapterId === chapterId && h.nodeId === condition.nodeId && h.choiceId === condition.choiceId);
      return made === (condition.equals ?? true);
    }
    case "variable": {
      const value = readVariable(state, narrative, condition.variable, condition.characterId);
      if (value === undefined) return false;
      if (typeof value === "number") {
        if (typeof condition.equals === "number" && value !== condition.equals) return false;
        return inRange(value, condition.min, condition.max);
      }
      if (typeof value === "boolean") return value === (typeof condition.equals === "boolean" ? condition.equals : true);
      return typeof condition.equals === "string" ? value === condition.equals : true;
    }
    case "event_occurred":
      return hasEvent(state, condition.eventId) === (condition.equals ?? true);
    case "knows":
      return knowsFact(state, condition.characterId, condition.factId, condition.source) === (condition.equals ?? true);
    case "any":
      return condition.conditions.some((c) => evaluateCondition(c, state, narrative));
    case "not":
      return !evaluateCondition(condition.condition, state, narrative);
  }
}

export function meetsConditions(conditions: readonly Condition[] | undefined, state: GameState, narrative: StoryNarrative): boolean {
  return (conditions ?? []).every((condition) => evaluateCondition(condition, state, narrative));
}

/** Applique les effets dans l'ordre. Un effet `trigger_ending` termine l'histoire et arrête la suite. */
export function applyEffects(state: GameState, effects: readonly Effect[] | undefined, narrative: StoryNarrative): GameState {
  return (effects ?? []).reduce<GameState>((current, effect) => {
    if (current.status === "story_end") return current;
    switch (effect.type) {
      case "set_flag":
        return { ...current, flags: { ...current.flags, [effect.flag]: effect.value } };
      case "relationship":
        return {
          ...current,
          relationships: adjustAffinity(current.relationships, effect.characterId, effect.delta, effect.stat, narrative.relationshipStats),
        };
      case "stat":
        return { ...current, stats: updateStat(current.stats, narrative.stats, effect.stat, effect) };
      case "unlock_scene":
        return { ...current, unlockedScenes: addUnique(current.unlockedScenes, effect.sceneId) };
      case "close_path":
        return { ...current, closedPaths: addUnique(current.closedPaths, effect.pathId) };
      case "trigger_ending":
        return { ...current, nodeId: null, status: "story_end", endingId: effect.endingId };
      case "set_variable":
        return { ...current, variables: updateStoryVariable(current.variables, narrative.variables, effect.variable, effect) };
      case "record_event":
        return { ...current, events: withEvent(current.events, effect.eventId) };
      case "grant_knowledge":
        if (!isOnStage(current, effect.characterId)) return current;
        return {
          ...current,
          knowledge: withKnowledge(current.knowledge, {
            characterId: effect.characterId,
            factId: effect.factId,
            source: effect.source,
          }),
        };
    }
  }, state);
}

/** Première variante dont toutes les conditions passent. */
export function firstMatchingVariant<T extends { conditions: Condition[] }>(
  variants: readonly T[] | undefined,
  state: GameState,
  narrative: StoryNarrative,
): T | undefined {
  return variants?.find((variant) => meetsConditions(variant.conditions, state, narrative));
}

export type ChoiceAvailability = "available" | "locked" | "closed" | "requires_payment";

export function getChoiceAvailability(choice: Choice, state: GameState, narrative: StoryNarrative): ChoiceAvailability {
  if (isPathClosed(state, choice.pathId)) return "closed";
  if (!meetsConditions(choice.conditions, state, narrative)) return "locked";

  // Une scène inaccessible bloque le choix, sauf si le choix lui-même l'ouvre ou si un repli existe.
  const sceneId = targetSceneId(choice.next);
  const scene = sceneId ? narrative.chapters.find((c) => c.chapterId === state.chapterId)?.scenes[sceneId] : undefined;
  if (scene && !scene.fallbackSceneId && !isSceneAccessible(scene, state)) {
    const after = applyEffects(state, choice.effects, narrative);
    if (after.status !== "story_end" && !isSceneAccessible(scene, after)) {
      return isPathClosed(after, scene.pathId) ? "closed" : "locked";
    }
  }

  // Les choix payants restent bloqués tant que l'économie n'existe pas côté serveur.
  if (choice.cost) return "requires_payment";
  return "available";
}

export function listChoices(node: ChoiceNode, state: GameState, narrative: StoryNarrative) {
  return node.choices
    .map((choice) => ({ choice, availability: getChoiceAvailability(choice, state, narrative) }))
    .filter(({ choice, availability }) => availability === "available" || !choice.hiddenWhenLocked);
}

export type ConsequenceEvent =
  | { type: "relationship"; characterId: Id; stat: Id; label: string; delta: number }
  | { type: "stat"; stat: Id; label: string; delta: number }
  | { type: "scene_unlocked"; sceneId: Id }
  | { type: "path_closed"; pathId: Id };

/** Changements visibles entre deux états, après application des bornes. */
export function describeConsequences(before: GameState, after: GameState, narrative: StoryNarrative): ConsequenceEvent[] {
  const events: ConsequenceEvent[] = [];
  for (const characterId of Object.keys(after.relationships)) {
    for (const definition of narrative.relationshipStats) {
      if (definition.hidden) continue;
      const delta =
        getAffinity(after.relationships, characterId, definition.id, narrative.relationshipStats) -
        getAffinity(before.relationships, characterId, definition.id, narrative.relationshipStats);
      if (delta !== 0) events.push({ type: "relationship", characterId, stat: definition.id, label: definition.label, delta });
    }
  }
  for (const definition of narrative.stats) {
    if (definition.hidden) continue;
    const delta = getStat(after.stats, definition) - getStat(before.stats, definition);
    if (delta !== 0) events.push({ type: "stat", stat: definition.id, label: definition.label, delta });
  }
  for (const sceneId of after.unlockedScenes) {
    if (!before.unlockedScenes.includes(sceneId)) events.push({ type: "scene_unlocked", sceneId });
  }
  for (const pathId of after.closedPaths) {
    if (!before.closedPaths.includes(pathId)) events.push({ type: "path_closed", pathId });
  }
  return events;
}
