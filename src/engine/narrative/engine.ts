import type { Id } from "@/domain/common";
import { applyEffects, getChoiceAvailability, meetsConditions } from "@/engine/choices";
import { initialVariables } from "@/engine/memory";
import { initialRelationships } from "@/engine/relationships";
import { initialStats } from "@/engine/stats";
import { applySceneOutfits, resolveStage } from "./presentation";
import { addUnique, findEnding, getChapter, getNode, getScene, isSceneAccessible } from "./scenes";
import type { ChapterScript, Consequences, GameState, Scene, StoryNarrative, StoryNode, Target } from "./types";

/**
 * Moteur narratif en TypeScript pur, sans dépendance à React.
 * Chaque fonction renvoie un nouvel état.
 */

const MAX_HOPS = 50;

export function initialConsequences(narrative: StoryNarrative): Consequences {
  return {
    flags: {},
    stats: initialStats(narrative.stats),
    relationships: initialRelationships(narrative.relationshipStats, narrative.initialRelationships),
    unlockedScenes: [],
    visitedScenes: [],
    closedPaths: [],
    history: [],
    variables: initialVariables(narrative.variables),
    events: [],
    knowledge: [],
  };
}

export function extractConsequences(state: Consequences): Consequences {
  const { flags, stats, relationships, unlockedScenes, visitedScenes, closedPaths, history, playerName, outfits, variables, events, knowledge } = state;
  return {
    flags, stats, relationships, unlockedScenes, visitedScenes, closedPaths, history,
    ...(playerName ? { playerName } : {}),
    ...(outfits ? { outfits } : {}),
    ...(variables && Object.keys(variables).length ? { variables } : {}),
    ...(events?.length ? { events } : {}),
    ...(knowledge?.length ? { knowledge } : {}),
  };
}

function withResolvedStage(state: GameState, stage: Scene["stage"] | undefined, narrative: StoryNarrative): GameState {
  if (!stage) return state;
  return { ...state, stage: resolveStage(stage, { ...state, stage }, narrative) };
}

export function getCurrentScene(narrative: StoryNarrative, state: GameState): Scene {
  return getScene(getChapter(narrative, state.chapterId), state.sceneId);
}

/** Nœud courant, ou `null` si une fin a été déclenchée directement. */
export function getCurrentNode(narrative: StoryNarrative, state: GameState): StoryNode | null {
  return state.nodeId === null ? null : getNode(getCurrentScene(narrative, state), state.nodeId);
}

function reachEnding(narrative: StoryNarrative, state: GameState, endingId: Id): GameState {
  if (!findEnding(narrative, endingId)) throw new Error(`Fin introuvable « ${endingId} » dans l'histoire ${narrative.storyId}.`);
  return { ...state, status: "story_end", endingId };
}

function settle(narrative: StoryNarrative, state: GameState): GameState {
  return state.status === "story_end" && state.endingId ? reachEnding(narrative, state, state.endingId) : state;
}

/** Suit un lien en résolvant scènes, embranchements et effets jusqu'à un point d'arrêt. */
function enter(narrative: StoryNarrative, chapter: ChapterScript, state: GameState, target: Target, forceSceneEntry = false): GameState {
  let current = state;
  let next = target;
  let force = forceSceneEntry;

  for (let hop = 0; hop < MAX_HOPS; hop++) {
    if (typeof next === "object" && "endingId" in next) {
      return reachEnding(narrative, { ...current, nodeId: null }, next.endingId);
    }

    let nodeId: Id;
    if (typeof next === "string") {
      nodeId = next;
    } else {
      const scene = getScene(chapter, next.sceneId);
      if (!isSceneAccessible(scene, current)) {
        if (!scene.fallbackSceneId) throw new Error(`Scène inaccessible « ${scene.id} » sans repli dans le chapitre ${chapter.chapterId}.`);
        next = { sceneId: scene.fallbackSceneId };
        continue;
      }
      if (force || scene.id !== current.sceneId) {
        force = false;
        current = settle(
          narrative,
          applyEffects(
            applySceneOutfits(
              (() => {
                const entered = withResolvedStage(
                  { ...current, sceneId: scene.id, visitedScenes: addUnique(current.visitedScenes, scene.id) },
                  scene.stage ?? current.stage ?? undefined,
                  narrative,
                );
                delete entered.lookChosenFor;
                return entered;
              })(),
              scene,
            ),
            scene.effects,
            narrative,
          ),
        );
        if (current.status === "story_end") return current;
      }
      nodeId = next.nodeId ?? scene.startNodeId;
    }

    const node = getNode(getScene(chapter, current.sceneId), nodeId);
    current = withResolvedStage({ ...current, nodeId: node.id }, node.stage, narrative);

    switch (node.type) {
      case "dialogue":
        return settle(narrative, applyEffects(current, node.effects, narrative));
      case "branch": {
        const match = node.branches.find((b) => meetsConditions(b.conditions, current, narrative));
        current = settle(narrative, applyEffects(current, match?.effects, narrative));
        if (current.status === "story_end") return current;
        next = match?.next ?? node.fallback;
        break;
      }
      case "choice": {
        const playable = node.choices.some((c) => getChoiceAvailability(c, current, narrative) === "available");
        if (playable || node.fallback === undefined) return current;
        next = node.fallback;
        break;
      }
      case "end":
        current = settle(narrative, applyEffects(current, node.effects, narrative));
        if (current.status === "story_end") return current;
        return node.endingId ? reachEnding(narrative, current, node.endingId) : { ...current, status: "chapter_end" };
    }
  }
  throw new Error(`Boucle d'embranchements dans le chapitre ${chapter.chapterId}.`);
}

function mergeCarryOver(narrative: StoryNarrative, carryOver: Partial<Consequences>): Consequences {
  const base = initialConsequences(narrative);
  return {
    ...base,
    ...carryOver,
    variables: { ...base.variables, ...carryOver.variables },
    events: carryOver.events ?? base.events,
    knowledge: carryOver.knowledge ?? base.knowledge,
  };
}

export function startChapter(narrative: StoryNarrative, chapterId: Id, carryOver: Partial<Consequences> = {}): GameState {
  const chapter = getChapter(narrative, chapterId);
  const state: GameState = {
    ...mergeCarryOver(narrative, carryOver),
    storyId: narrative.storyId,
    chapterId,
    sceneId: chapter.startSceneId,
    nodeId: null,
    stage: null,
    status: "playing",
    endingId: null,
  };
  return enter(narrative, chapter, state, { sceneId: chapter.startSceneId }, true);
}

/** Démarre un chapitre directement sur une scène, pour l'aperçu du Studio. */
export function startAtScene(narrative: StoryNarrative, chapterId: Id, sceneId: Id, nodeId: Id | undefined, carryOver: Partial<Consequences> = {}): GameState {
  const chapter = getChapter(narrative, chapterId);
  getScene(chapter, sceneId);
  const state: GameState = {
    ...mergeCarryOver(narrative, carryOver),
    storyId: narrative.storyId,
    chapterId,
    sceneId,
    nodeId: null,
    stage: null,
    status: "playing",
    endingId: null,
  };
  return enter(narrative, chapter, state, nodeId ? { sceneId, nodeId } : { sceneId }, true);
}

export function advance(narrative: StoryNarrative, state: GameState): GameState {
  if (state.status !== "playing") return state;
  const node = getCurrentNode(narrative, state);
  return node?.type === "dialogue" ? enter(narrative, getChapter(narrative, state.chapterId), state, node.next) : state;
}

export function choose(narrative: StoryNarrative, state: GameState, choiceId: Id): GameState {
  if (state.status !== "playing") return state;
  const node = getCurrentNode(narrative, state);
  if (node?.type !== "choice") return state;
  const choice = node.choices.find((c) => c.id === choiceId);
  if (!choice || getChoiceAvailability(choice, state, narrative) !== "available") return state;

  const record = { chapterId: state.chapterId, sceneId: state.sceneId, nodeId: node.id, choiceId };
  const next = settle(narrative, applyEffects({ ...state, history: [...state.history, record] }, choice.effects, narrative));
  if (next.status === "story_end") return next;
  return enter(narrative, getChapter(narrative, state.chapterId), next, choice.next);
}

/** Texte de conclusion de l'état courant. */
export function getOutcome(narrative: StoryNarrative, state: GameState) {
  if (state.status === "playing") return null;
  const node = getCurrentNode(narrative, state);
  const end = node?.type === "end" ? node : null;
  const ending = state.endingId ? findEnding(narrative, state.endingId) : undefined;
  return {
    ending: ending ?? null,
    title: end?.title ?? ending?.title ?? "Fin du chapitre",
    text: end?.text ?? ending?.text ?? "",
  };
}

/** Vérifie qu'un état sauvegardé correspond encore au contenu de l'histoire. */
export function isStateCompatible(narrative: StoryNarrative, state: GameState): boolean {
  if (state.storyId !== narrative.storyId) return false;
  const chapter = narrative.chapters.find((c) => c.chapterId === state.chapterId);
  const scene = chapter && Object.hasOwn(chapter.scenes, state.sceneId) ? chapter.scenes[state.sceneId] : undefined;
  if (!scene) return false;
  if (state.endingId !== null && !findEnding(narrative, state.endingId)) return false;
  if (state.nodeId === null) return state.status === "story_end" && state.endingId !== null;
  return Object.hasOwn(scene.nodes, state.nodeId);
}
