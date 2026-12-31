import type { Id } from "@/domain/common";
import { newWriteId } from "@/data/progress/compare";
import { advance, choose, extractConsequences, getCurrentNode } from "@/engine/narrative/engine";
import type { Effect, StoryNarrative } from "@/engine/narrative/types";
import { continueToNextChapter, createProgress, recordState, startStory } from "@/engine/progression";
import type { KeyValueStorage } from "@/services/platform";
import { memoryFromState, withMemory } from "./state";
import type { PlaythroughRepository, PlaythroughSetup, StoryPlaythrough } from "./types";

export const LOCAL_PLAYTHROUGH_PREFIX = "is:playthrough:";

type Clock = () => string;
type NarrativeLookup = (storyId: Id) => StoryNarrative | null;

const playerPrefix = (playerId: Id) => `${LOCAL_PLAYTHROUGH_PREFIX}${encodeURIComponent(playerId)}:`;
const playthroughKey = (playerId: Id, playthroughId: Id) => `${playerPrefix(playerId)}${playthroughId}`;

function parseRecord(raw: string | null, playerId: Id): StoryPlaythrough | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as StoryPlaythrough;
    if (!value || value.playerId !== playerId || !value.id || !value.state) return null;
    return value;
  } catch {
    return null;
  }
}

function completedFrom(state: StoryPlaythrough["state"], previous: Id[]): Id[] {
  if (state.status === "playing") return previous;
  return previous.includes(state.chapterId) ? previous : [...previous, state.chapterId];
}

function snapshot(current: StoryPlaythrough, state: StoryPlaythrough["state"], now: string, extra: Partial<StoryPlaythrough> = {}): StoryPlaythrough {
  const memory = memoryFromState(state);
  const choices = memory.choices.map((c, index) => {
    const prior = current.choices.find((p) => p.chapterId === c.chapterId && p.sceneId === c.sceneId && p.nodeId === c.nodeId && p.optionId === c.optionId)
      ?? current.choices[index];
    return { ...c, decidedAt: prior?.decidedAt ?? now, appliedEffects: prior?.appliedEffects ?? [] };
  });
  return withMemory({
    ...current,
    ...extra,
    revision: current.revision + 1,
    savedAt: now,
    updatedAt: now,
    completedChapterIds: completedFrom(state, extra.completedChapterIds ?? current.completedChapterIds),
    choices,
    state,
  });
}

/**
 * Parties sur l'appareil. Le modèle (choix, variables, événements, souvenirs)
 * est le même que côté compte ; sans vérification serveur.
 */
export function createLocalPlaythroughRepository(
  storage: KeyValueStorage,
  resolveNarrative: NarrativeLookup,
  clock: Clock = () => new Date().toISOString(),
): PlaythroughRepository {
  const read = (playerId: Id, playthroughId: Id) => parseRecord(storage.get(playthroughKey(playerId, playthroughId)), playerId);
  const write = (record: StoryPlaythrough) => {
    const key = playthroughKey(record.playerId, record.id);
    const raw = JSON.stringify(record);
    storage.set(key, raw);
    return storage.get(key) === raw;
  };
  const all = (playerId: Id) =>
    storage
      .keys(playerPrefix(playerId))
      .flatMap((key) => parseRecord(storage.get(key), playerId) ?? [])
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  function archiveActive(playerId: Id, storyId: Id, now: string) {
    for (const record of all(playerId)) {
      if (record.storyId === storyId && record.status === "active") {
        write({ ...record, status: "archived", revision: record.revision + 1, savedAt: now, updatedAt: now });
      }
    }
  }

  return {
    scope: "device",
    async list(playerId, storyId) {
      return all(playerId).filter((r) => !storyId || r.storyId === storyId);
    },
    async load(playerId, playthroughId) {
      return read(playerId, playthroughId);
    },
    async active(playerId, storyId) {
      return all(playerId).find((r) => r.storyId === storyId && r.status === "active") ?? null;
    },
    async create(playerId, storyId, setup: PlaythroughSetup = {}) {
      const narrative = resolveNarrative(storyId);
      if (!narrative || narrative.storyId !== storyId) return { ok: false, reason: "unavailable", playthrough: null };
      const now = clock();
      archiveActive(playerId, storyId, now);
      const started = startStory(narrative, now, createProgress(storyId, now), setup.playerName ? { playerName: setup.playerName } : undefined);
      if (!started.checkpoint) return { ok: false, reason: "unavailable", playthrough: null };
      const record = withMemory({
        id: newWriteId(),
        playerId,
        storyId,
        status: "active",
        revision: 1,
        savedAt: now,
        updatedAt: now,
        completedChapterIds: started.completedChapterIds,
        state: started.checkpoint,
      });
      if (!write(record)) return { ok: false, reason: "unavailable", playthrough: null };
      return { ok: true, status: "created", playthrough: record };
    },
    async applyChoice(playerId, playthroughId, choiceId) {
      const current = read(playerId, playthroughId);
      if (!current) return { ok: false, reason: "unavailable", playthrough: null };
      if (current.status !== "active") return { ok: false, reason: "archived", playthrough: current };
      const narrative = resolveNarrative(current.storyId);
      if (!narrative) return { ok: false, reason: "unavailable", playthrough: current };
      const node = getCurrentNode(narrative, current.state);
      const choice = node?.type === "choice" ? node.choices.find((c) => c.id === choiceId) : undefined;
      const next = choose(narrative, current.state, choiceId);
      if (next === current.state) return { ok: false, reason: "illegal_choice", playthrough: current };
      const now = clock();
      const record = snapshot(current, next, now);
      const last = record.choices[record.choices.length - 1];
      if (last && last.optionId === choiceId) last.appliedEffects = (choice?.effects ?? []) as Effect[];
      if (!write(record)) return { ok: false, reason: "unavailable", playthrough: current };
      return { ok: true, status: "applied", playthrough: record };
    },
    async advance(playerId, playthroughId) {
      const current = read(playerId, playthroughId);
      if (!current) return { ok: false, reason: "unavailable", playthrough: null };
      if (current.status !== "active") return { ok: false, reason: "archived", playthrough: current };
      const narrative = resolveNarrative(current.storyId);
      if (!narrative) return { ok: false, reason: "unavailable", playthrough: current };
      const next = advance(narrative, current.state);
      if (next === current.state) return { ok: false, reason: "illegal_advance", playthrough: current };
      const record = snapshot(current, next, clock());
      if (!write(record)) return { ok: false, reason: "unavailable", playthrough: current };
      return { ok: true, status: "advanced", playthrough: record };
    },
    async continueChapter(playerId, playthroughId) {
      const current = read(playerId, playthroughId);
      if (!current) return { ok: false, reason: "unavailable", playthrough: null };
      if (current.status !== "active") return { ok: false, reason: "archived", playthrough: current };
      if (current.state.status !== "chapter_end") return { ok: false, reason: "not_chapter_end", playthrough: current };
      const narrative = resolveNarrative(current.storyId);
      if (!narrative) return { ok: false, reason: "unavailable", playthrough: current };
      const progress = recordState(
        {
          ...createProgress(current.storyId, current.updatedAt),
          completedChapterIds: current.completedChapterIds,
          checkpoint: current.state,
          chapterEntries: { [current.state.chapterId]: extractConsequences(current.state) },
        },
        current.state,
        current.updatedAt,
      );
      const next = continueToNextChapter(narrative, progress, clock());
      if (!next.checkpoint || next.checkpoint === current.state) {
        return { ok: false, reason: "no_next_chapter", playthrough: current };
      }
      const record = snapshot(current, next.checkpoint, next.updatedAt, { completedChapterIds: next.completedChapterIds });
      if (!write(record)) return { ok: false, reason: "unavailable", playthrough: current };
      return { ok: true, status: "continued", playthrough: record };
    },
  };
}
