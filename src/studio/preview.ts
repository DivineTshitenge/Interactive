import { createLocalProgressRepository } from "@/data/progress/local-repository";
import { createProgressStore } from "@/data/progress/store";
import type { Id, IsoDate } from "@/domain/common";
import { initialConsequences, startAtScene } from "@/engine/narrative/engine";
import type { Consequences, StoryNarrative } from "@/engine/narrative/types";
import { createProgress, recordState, replayChapter, startStory, type StoryProgress } from "@/engine/progression";
import type { KeyValueStorage } from "@/services/platform";

export const PREVIEW_PLAYER_ID = "preview";

/** Progression éphémère : rien n'est écrit sur l'appareil ni sur le compte. */
export function createPreviewStore() {
  const data = new Map<string, string>();
  const storage: KeyValueStorage = {
    get: (k) => data.get(k) ?? null,
    set: (k, v) => void data.set(k, v),
    remove: (k) => void data.delete(k),
    keys: (prefix) => [...data.keys()].filter((k) => k.startsWith(prefix)),
  };
  return createProgressStore(createLocalProgressRepository(storage), PREVIEW_PLAYER_ID);
}

/** Démarre l'aperçu au chapitre demandé, avec des conséquences de départ facultatives. */
export function startPreview(narrative: StoryNarrative, now: IsoDate, chapterId?: Id | null, carryOver: Partial<Consequences> = {}, sceneId?: Id | null, nodeId?: Id | null): StoryProgress {
  const index = chapterId ? narrative.chapters.findIndex((c) => c.chapterId === chapterId) : 0;
  if (index < 0) throw new Error(`Chapitre introuvable « ${chapterId} ».`);
  if (sceneId) {
    const target = narrative.chapters[index].chapterId;
    const base = initialConsequences(narrative);
    const entry: Consequences = {
      ...base,
      ...carryOver,
      flags: { ...base.flags, ...carryOver.flags },
      stats: { ...base.stats, ...carryOver.stats },
      relationships: { ...base.relationships, ...carryOver.relationships },
      variables: { ...base.variables, ...carryOver.variables },
      events: carryOver.events ?? base.events,
      knowledge: carryOver.knowledge ?? base.knowledge,
    };
    const state = startAtScene(narrative, target, sceneId, nodeId ?? undefined, entry);
    return recordState({ ...createProgress(narrative.storyId, now), chapterEntries: { [target]: entry } }, state, now);
  }
  if (index === 0 && !Object.keys(carryOver).length) return startStory(narrative, now);
  const target = narrative.chapters[index].chapterId;
  const base = initialConsequences(narrative);
  const entry: Consequences = {
    ...base,
    ...carryOver,
    flags: { ...base.flags, ...carryOver.flags },
    stats: { ...base.stats, ...carryOver.stats },
    relationships: { ...base.relationships, ...carryOver.relationships },
    variables: { ...base.variables, ...carryOver.variables },
    events: carryOver.events ?? base.events,
    knowledge: carryOver.knowledge ?? base.knowledge,
  };
  return replayChapter(
    narrative,
    { ...createProgress(narrative.storyId, now), completedChapterIds: narrative.chapters.slice(0, index).map((c) => c.chapterId), chapterEntries: { [target]: entry } },
    target,
    now,
  );
}
