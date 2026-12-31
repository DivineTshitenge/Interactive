import type { Id, IsoDate } from "@/domain/common";
import type { PlayerStats } from "@/domain/player";
import type { ChapterSummary } from "@/domain/story";
import { advance, choose, extractConsequences, initialConsequences, isStateCompatible, startChapter } from "@/engine/narrative/engine";
import { confirmLookChoice } from "@/engine/narrative/presentation";
import type { CharacterAppearance } from "@/engine/wardrobe/types";
import { addUnique } from "@/engine/narrative/scenes";
import type { Consequences, GameState, StoryNarrative } from "@/engine/narrative/types";

/** Progression d'un joueur dans une seule histoire. */
export interface StoryProgress {
  storyId: Id;
  currentChapterId: Id | null;
  currentSceneId: Id | null;
  completedChapterIds: Id[];
  /** Partie en cours : position, choix, relations, statistiques et scènes débloquées. */
  checkpoint: GameState | null;
  /** Conséquences à l'entrée de chaque chapitre joué, pour le rejouer sans cumuler les effets. */
  chapterEntries: Record<Id, Consequences>;
  /** Fins obtenues, conservées même après avoir recommencé l'histoire. */
  endingsReached: Id[];
  updatedAt: IsoDate;
}

export type ChapterState = "completed" | "available" | "locked" | "unavailable";

export function getCompletionRatio(progress: StoryProgress, chapterCount: number): number {
  if (chapterCount <= 0) return 0;
  return Math.min(1, new Set(progress.completedChapterIds).size / chapterCount);
}

export function getChapterState(
  chapters: readonly ChapterSummary[],
  chapter: ChapterSummary,
  progress: StoryProgress | null,
): ChapterState {
  if (!chapter.isAvailable) return "unavailable";
  const done = progress?.completedChapterIds ?? [];
  if (done.includes(chapter.id)) return "completed";
  const previous = chapters.find((c) => c.number === chapter.number - 1);
  if (!previous) return "available";
  // Une fin de l'histoire atteinte plus tôt ferme l'accès aux chapitres suivants.
  const state = progress?.checkpoint;
  const endedEarly = state?.status === "story_end" && state.chapterId === previous.id;
  return done.includes(previous.id) && !endedEarly ? "available" : "locked";
}

export function completeChapter(progress: StoryProgress, chapterId: Id, now: IsoDate): StoryProgress {
  return { ...progress, completedChapterIds: addUnique(progress.completedChapterIds, chapterId), updatedAt: now };
}

export function createProgress(storyId: Id, now: IsoDate): StoryProgress {
  return { storyId, currentChapterId: null, currentSceneId: null, completedChapterIds: [], checkpoint: null, chapterEntries: {}, endingsReached: [], updatedAt: now };
}

function assertSameStory(narrative: StoryNarrative, progress: StoryProgress) {
  if (progress.storyId !== narrative.storyId) {
    throw new Error(`La progression de « ${progress.storyId} » ne peut pas s'appliquer à « ${narrative.storyId} ».`);
  }
}

/** Enregistre un nouvel état de partie dans la progression. */
export function recordState(progress: StoryProgress, state: GameState, now: IsoDate): StoryProgress {
  if (state.storyId !== progress.storyId) throw new Error(`État de « ${state.storyId} » incompatible avec « ${progress.storyId} ».`);
  let next: StoryProgress = { ...progress, currentChapterId: state.chapterId, currentSceneId: state.sceneId, checkpoint: state, updatedAt: now };
  if (state.status !== "playing") next = completeChapter(next, state.chapterId, now);
  if (state.endingId) next = { ...next, endingsReached: addUnique(next.endingsReached, state.endingId) };
  return next;
}

function enterChapter(narrative: StoryNarrative, progress: StoryProgress, chapterId: Id, entry: Consequences, now: IsoDate): StoryProgress {
  const state = startChapter(narrative, chapterId, entry);
  const index = narrative.chapters.findIndex((c) => c.chapterId === chapterId);
  const earlier = narrative.chapters.slice(0, index).map((c) => c.chapterId);
  // Rejouer un chapitre efface la suite de la partie en cours.
  const chapterEntries: Record<Id, Consequences> = { [chapterId]: entry };
  for (const id of earlier) if (progress.chapterEntries[id]) chapterEntries[id] = progress.chapterEntries[id];
  return recordState(
    { ...progress, chapterEntries, completedChapterIds: progress.completedChapterIds.filter((id) => earlier.includes(id)) },
    state,
    now,
  );
}

export interface PlaySetup {
  playerName?: string;
  outfits?: Consequences["outfits"];
}

export function startStory(narrative: StoryNarrative, now: IsoDate, previous?: StoryProgress | null, setup?: PlaySetup): StoryProgress {
  const first = narrative.chapters[0];
  if (!first) throw new Error(`L'histoire « ${narrative.storyId} » n'a aucun chapitre jouable.`);
  if (previous) assertSameStory(narrative, previous);
  const base = { ...createProgress(narrative.storyId, now), endingsReached: previous?.endingsReached ?? [] };
  const kept = previous?.checkpoint ? extractConsequences(previous.checkpoint) : null;
  const entry: Consequences = {
    ...initialConsequences(narrative),
    ...(setup?.playerName || kept?.playerName ? { playerName: setup?.playerName || kept?.playerName } : {}),
    ...(setup?.outfits || kept?.outfits ? { outfits: setup?.outfits ?? kept?.outfits } : {}),
  };
  return enterChapter(narrative, base, first.chapterId, entry, now);
}

export function getNextChapterId(narrative: StoryNarrative, progress: StoryProgress): Id | null {
  const state = progress.checkpoint;
  if (!state || state.status !== "chapter_end") return null;
  const index = narrative.chapters.findIndex((c) => c.chapterId === state.chapterId);
  return narrative.chapters[index + 1]?.chapterId ?? null;
}

/** Passe au chapitre suivant en conservant toutes les conséquences. */
export function continueToNextChapter(narrative: StoryNarrative, progress: StoryProgress, now: IsoDate): StoryProgress {
  assertSameStory(narrative, progress);
  const nextId = getNextChapterId(narrative, progress);
  if (!nextId || !progress.checkpoint) return progress;
  return enterChapter(narrative, progress, nextId, extractConsequences(progress.checkpoint), now);
}

export function replayChapter(narrative: StoryNarrative, progress: StoryProgress, chapterId: Id, now: IsoDate): StoryProgress {
  assertSameStory(narrative, progress);
  const entry = progress.chapterEntries[chapterId];
  if (!entry || !narrative.chapters.some((c) => c.chapterId === chapterId)) return progress;
  return enterChapter(narrative, progress, chapterId, entry, now);
}

function step(narrative: StoryNarrative, progress: StoryProgress, now: IsoDate, run: (state: GameState) => GameState): StoryProgress {
  assertSameStory(narrative, progress);
  if (!progress.checkpoint) return progress;
  const state = run(progress.checkpoint);
  return state === progress.checkpoint ? progress : recordState(progress, state, now);
}

export function advanceProgress(narrative: StoryNarrative, progress: StoryProgress, now: IsoDate): StoryProgress {
  return step(narrative, progress, now, (state) => advance(narrative, state));
}

export function chooseInProgress(narrative: StoryNarrative, progress: StoryProgress, choiceId: Id, now: IsoDate): StoryProgress {
  return step(narrative, progress, now, (state) => choose(narrative, state, choiceId));
}

export function confirmLookInProgress(narrative: StoryNarrative, progress: StoryProgress, characterId: Id, appearance: CharacterAppearance, now: IsoDate): StoryProgress {
  return step(narrative, progress, now, (state) => confirmLookChoice(state, characterId, appearance));
}

/**
 * Ouvre une histoire : reprend la partie sauvegardée, démarre, ou rejoint
 * le chapitre demandé s'il est accessible.
 */
export function openStory(narrative: StoryNarrative, saved: StoryProgress | null, now: IsoDate, requestedChapterId?: Id | null): StoryProgress {
  if (!saved) return startStory(narrative, now);
  assertSameStory(narrative, saved);
  if (!saved.checkpoint || !isStateCompatible(narrative, saved.checkpoint)) {
    const known = saved.endingsReached.filter((id) => narrative.endings.some((e) => e.id === id));
    return startStory(narrative, now, { ...saved, endingsReached: known });
  }
  if (!requestedChapterId || requestedChapterId === saved.currentChapterId) return saved;
  if (requestedChapterId === getNextChapterId(narrative, saved)) return continueToNextChapter(narrative, saved, now);
  return replayChapter(narrative, saved, requestedChapterId, now);
}

export function computePlayerStats(list: readonly StoryProgress[]): PlayerStats {
  return {
    storiesStarted: list.length,
    chaptersCompleted: list.reduce((sum, p) => sum + p.completedChapterIds.length, 0),
    choicesMade: list.reduce((sum, p) => sum + (p.checkpoint?.history.length ?? 0), 0),
  };
}
