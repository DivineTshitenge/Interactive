import type { Id } from "@/domain/common";
import { LOCAL_PLAYER_ID, type ProgressRepository } from "@/data/progress/types";
import { deviceStorage } from "@/services/platform";
import { getSupabaseClient } from "@/services/supabase/client";
import type { StoryNarrative } from "@/engine/narrative/types";
import { mergeEndings } from "@/data/progress/compare";
import { playthroughToProgress } from "./state";
import { createLocalPlaythroughRepository } from "./local-repository";
import { createSupabasePlaythroughRepository } from "./supabase-repository";
import type { PlaythroughRepository, PlaythroughResult, StoryPlaythrough } from "./types";

export { playthroughPosition } from "./types";
export { hydratePlaythrough, keepPresentation, knowledgeOf, playthroughToProgress, relationshipsOf } from "./state";
export { createLocalPlaythroughRepository, LOCAL_PLAYTHROUGH_PREFIX } from "./local-repository";
export { createSupabasePlaythroughRepository } from "./supabase-repository";
export {
  libraryProgressFrom,
  openReaderPlaythrough,
  progressFromPlaythrough,
  startReaderPlaythrough,
  visibleJournalVariables,
} from "./reader";
export type { PlaythroughChoice, PlaythroughRepository, PlaythroughResult, PlaythroughSetup, PlaythroughVariable, StoryPlaythrough } from "./types";
export type { ReaderOpening, VisibleJournalVariable } from "./reader";

export type NarrativeLookup = (storyId: Id) => StoryNarrative | null;

let local: PlaythroughRepository | null = null;
let account: PlaythroughRepository | null = null;
let localLookup: NarrativeLookup = () => null;
const narratives = new Map<Id, StoryNarrative>();

/** Enregistre le catalogue local, pour que les visiteurs sans compte jouent le même modèle. */
export function setPlaythroughNarratives(lookup: NarrativeLookup) {
  localLookup = lookup;
  local = null;
}

/** Ajoute le scénario courant au registre local, sans remplacer les parties déjà stockées. */
export function registerPlaythroughNarrative(narrative: StoryNarrative) {
  narratives.set(narrative.storyId, narrative);
  localLookup = (id) => narratives.get(id) ?? null;
}

export function getLocalPlaythroughRepository(): PlaythroughRepository {
  local ??= createLocalPlaythroughRepository(deviceStorage, (storyId) => localLookup(storyId));
  return local;
}

export function getAccountPlaythroughs(): PlaythroughRepository | null {
  if (account) return account;
  const client = getSupabaseClient();
  if (!client) return null;
  account = createSupabasePlaythroughRepository(client);
  return account;
}

/** Source des parties : local pour un visiteur, Supabase dès qu'une partie est liée au compte. */
export function getPlaythroughRepository(playerId: Id): PlaythroughRepository {
  if (playerId === LOCAL_PLAYER_ID) return getLocalPlaythroughRepository();
  const remote = getAccountPlaythroughs();
  if (!remote) throw new Error("Supabase n'est pas disponible.");
  return remote;
}

/**
 * Met à jour la bibliothèque (`story_progress`) pour la partie active, en local.
 * Côté compte, le miroir est écrit par la fonction Postgres.
 */
export async function reflectActivePlaythrough(
  progress: ProgressRepository,
  playerId: Id,
  playthrough: StoryPlaythrough,
): Promise<void> {
  if (playthrough.status !== "active" || progress.scope !== "device") return;
  const current = await progress.load(playerId, playthrough.storyId);
  const next = playthroughToProgress(playthrough, current?.progress.endingsReached ?? []);
  next.endingsReached = mergeEndings(current?.progress.endingsReached ?? [], next.endingsReached);
  await progress.save(playerId, next, current?.revision ?? 0);
}

export async function createAndReflect(
  playthroughs: PlaythroughRepository,
  progress: ProgressRepository | null,
  playerId: Id,
  storyId: Id,
  setup?: { playerName?: string },
): Promise<PlaythroughResult> {
  const result = await playthroughs.create(playerId, storyId, setup);
  if (result.ok && progress) await reflectActivePlaythrough(progress, playerId, result.playthrough);
  return result;
}
