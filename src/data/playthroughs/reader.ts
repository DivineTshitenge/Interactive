import type { Id } from "@/domain/common";
import { mergeEndings } from "@/data/progress/compare";
import type { SaveRecord } from "@/data/progress/types";
import { getStoryVariable } from "@/engine/memory";
import { needsPlayerSetup } from "@/engine/narrative/presentation";
import type { GameState, StoryNarrative, StoryVariableValue } from "@/engine/narrative/types";
import { getNextChapterId, openStory, type PlaySetup, type StoryProgress } from "@/engine/progression";
import { hydratePlaythrough, playthroughToProgress } from "./state";
import type { PlaythroughRepository, StoryPlaythrough } from "./types";

export type ReaderOpening =
  | { kind: "setup" }
  | { kind: "failed" }
  | { kind: "ready"; playthrough: StoryPlaythrough | null; progress: StoryProgress; revision: number };

export interface VisibleJournalVariable {
  id: Id;
  label: string;
  value: StoryVariableValue;
}

/** Variables d'histoire affichables : les faits, événements et variables masquées restent hors journal. */
export function visibleJournalVariables(narrative: StoryNarrative, state: GameState): VisibleJournalVariable[] {
  return (narrative.variables ?? [])
    .filter((definition) => !definition.hidden)
    .map((definition) => ({ id: definition.id, label: definition.label, value: getStoryVariable(state, definition) }));
}

export function progressFromPlaythrough(
  playthrough: StoryPlaythrough,
  saved: SaveRecord | null,
  previous?: GameState | null,
): StoryProgress {
  const endings = mergeEndings(saved?.progress.endingsReached ?? [], playthrough.state.endingId ? [playthrough.state.endingId] : []);
  return playthroughToProgress(hydratePlaythrough(playthrough, previous ?? saved?.progress.checkpoint), endings, previous ?? saved?.progress.checkpoint);
}

async function continueIfRequested(
  playthroughs: PlaythroughRepository,
  playerId: Id,
  playthrough: StoryPlaythrough,
  narrative: StoryNarrative,
  saved: SaveRecord | null,
  requestedChapterId: Id | null | undefined,
): Promise<StoryPlaythrough> {
  if (!requestedChapterId || requestedChapterId === playthrough.state.chapterId) return playthrough;
  const current = progressFromPlaythrough(playthrough, saved);
  if (requestedChapterId !== getNextChapterId(narrative, current)) return playthrough;
  const continued = await playthroughs.continueChapter(playerId, playthrough.id);
  return continued.ok ? continued.playthrough : playthrough;
}

/**
 * Ouvre le lecteur : partie active, sinon sauvegarde existante (reprise), sinon nouvelle partie.
 * Un `?chapitre=` ne rejoue pas une partie : il n'avance que vers le chapitre suivant déjà débloqué.
 */
export async function openReaderPlaythrough(input: {
  narrative: StoryNarrative;
  playerId: Id;
  playthroughs: PlaythroughRepository;
  saved: SaveRecord | null;
  requestedChapterId?: Id | null;
  hasPlayable: boolean;
  now: string;
}): Promise<ReaderOpening> {
  const { narrative, playerId, playthroughs, saved, requestedChapterId, hasPlayable, now } = input;
  const active = await playthroughs.active(playerId, narrative.storyId);
  if (active) {
    const playthrough = await continueIfRequested(playthroughs, playerId, active, narrative, saved, requestedChapterId);
    return {
      kind: "ready",
      playthrough,
      progress: progressFromPlaythrough(playthrough, saved),
      revision: saved?.revision ?? 0,
    };
  }
  if (saved?.progress.checkpoint) {
    return {
      kind: "ready",
      playthrough: null,
      progress: openStory(narrative, saved.progress, now, requestedChapterId),
      revision: saved.revision,
    };
  }
  if (needsPlayerSetup(narrative, hasPlayable)) return { kind: "setup" };
  const created = await playthroughs.create(playerId, narrative.storyId);
  if (!created.ok) return { kind: "failed" };
  return {
    kind: "ready",
    playthrough: created.playthrough,
    progress: progressFromPlaythrough(created.playthrough, saved),
    revision: saved?.revision ?? 0,
  };
}

export async function startReaderPlaythrough(
  playthroughs: PlaythroughRepository,
  playerId: Id,
  narrative: StoryNarrative,
  setup: PlaySetup,
  saved: SaveRecord | null,
): Promise<Extract<ReaderOpening, { kind: "ready" | "failed" }>> {
  const created = await playthroughs.create(playerId, narrative.storyId, setup.playerName ? { playerName: setup.playerName } : undefined);
  if (!created.ok) return { kind: "failed" };
  const presentation: GameState = {
    ...created.playthrough.state,
    ...(setup.playerName ? { playerName: setup.playerName } : {}),
    ...(setup.outfits ? { outfits: setup.outfits } : {}),
  };
  const playthrough = hydratePlaythrough(created.playthrough, presentation);
  return {
    kind: "ready",
    playthrough,
    progress: progressFromPlaythrough(playthrough, saved, presentation),
    revision: saved?.revision ?? 0,
  };
}

export function libraryProgressFrom(playthrough: StoryPlaythrough, current: StoryProgress | null): StoryProgress {
  return playthroughToProgress(playthrough, current?.endingsReached ?? [], current?.checkpoint);
}
