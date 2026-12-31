import type { Id } from "@/domain/common";
import { extractConsequences } from "@/engine/narrative/engine";
import type { GameState, KnowledgeRecord, StoryVariableKind, StoryVariableValue } from "@/engine/narrative/types";
import { mergeEndings } from "@/data/progress/compare";
import type { StoryProgress } from "@/engine/progression";
import type { PlaythroughChoice, PlaythroughVariable, StoryPlaythrough } from "./types";

export function variableKindOf(value: StoryVariableValue): StoryVariableKind {
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "boolean";
  return "text";
}

/** Projection relationnelle de l'état moteur, pour le même modèle en local et en base. */
export function memoryFromState(state: GameState): {
  variables: PlaythroughVariable[];
  events: Id[];
  knowledge: KnowledgeRecord[];
  choices: Omit<PlaythroughChoice, "decidedAt" | "appliedEffects">[];
} {
  const variables: PlaythroughVariable[] = [];
  for (const [key, value] of Object.entries(state.flags)) {
    variables.push({ slot: "flag", key, kind: "boolean", value });
  }
  for (const [key, value] of Object.entries(state.stats)) {
    variables.push({ slot: "stat", key, kind: "number", value });
  }
  for (const [key, value] of Object.entries(state.variables ?? {})) {
    variables.push({ slot: "variable", key, kind: variableKindOf(value), value });
  }
  for (const [characterId, stats] of Object.entries(state.relationships)) {
    for (const [key, value] of Object.entries(stats)) {
      variables.push({ slot: "relationship", key, kind: "number", value, characterId });
    }
  }
  return {
    variables,
    events: [...(state.events ?? [])],
    knowledge: [...(state.knowledge ?? [])],
    choices: state.history.map((h) => ({
      chapterId: h.chapterId,
      sceneId: h.sceneId,
      nodeId: h.nodeId,
      optionId: h.choiceId,
    })),
  };
}

export function withMemory(playthrough: Omit<StoryPlaythrough, "variables" | "events" | "knowledge" | "choices"> & { choices?: StoryPlaythrough["choices"] }): StoryPlaythrough {
  const memory = memoryFromState(playthrough.state);
  return {
    ...playthrough,
    variables: memory.variables,
    events: memory.events,
    knowledge: memory.knowledge,
    choices: playthrough.choices ?? memory.choices.map((c) => ({ ...c, decidedAt: playthrough.updatedAt, appliedEffects: [] })),
  };
}

/**
 * Conserve la présentation (nom, tenues) absente des tables de partie :
 * le miroir `story_progress` et l'état en mémoire la portent déjà.
 */
export function keepPresentation(state: GameState, previous?: GameState | null): GameState {
  if (!previous) return state;
  const playerName = state.playerName ?? previous.playerName;
  const outfits = state.outfits ?? previous.outfits;
  const lookChosenFor = state.lookChosenFor ?? previous.lookChosenFor;
  if (playerName === state.playerName && outfits === state.outfits && lookChosenFor === state.lookChosenFor) return state;
  return {
    ...state,
    ...(playerName ? { playerName } : {}),
    ...(outfits ? { outfits } : {}),
    ...(lookChosenFor ? { lookChosenFor } : {}),
  };
}

export function hydratePlaythrough(playthrough: StoryPlaythrough, previous?: GameState | null): StoryPlaythrough {
  const state = keepPresentation(playthrough.state, previous);
  return state === playthrough.state ? playthrough : { ...playthrough, state };
}

/** Progression bibliothèque : la partie active, les fins restent au joueur et à l'histoire. */
export function playthroughToProgress(playthrough: StoryPlaythrough, endingsReached: Id[] = [], previous?: GameState | null): StoryProgress {
  const state = keepPresentation(playthrough.state, previous);
  return {
    storyId: playthrough.storyId,
    currentChapterId: state.chapterId,
    currentSceneId: state.sceneId,
    completedChapterIds: playthrough.completedChapterIds,
    checkpoint: state,
    chapterEntries: { [state.chapterId]: extractConsequences(state) },
    endingsReached: mergeEndings(endingsReached, state.endingId ? [state.endingId] : []),
    updatedAt: playthrough.updatedAt,
  };
}

export function relationshipsOf(playthrough: StoryPlaythrough): GameState["relationships"] {
  return playthrough.state.relationships;
}

export function knowledgeOf(playthrough: StoryPlaythrough): KnowledgeRecord[] {
  return playthrough.knowledge;
}
