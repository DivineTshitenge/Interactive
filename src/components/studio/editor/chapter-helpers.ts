import { randomId, type StudioChapter, type StudioStory } from "@/studio/model";
import { createScript } from "@/studio/script";

export const defaultBackground = (doc: StudioStory) => doc.backdropAsset || doc.bannerAsset || doc.coverAsset;

export function newChapter(doc: StudioStory): StudioChapter {
  const id = `ch-${randomId(8)}`;
  return { id, title: `Chapitre ${doc.chapters.length + 1}`, summary: "", durationMinutes: 10, isAvailable: true, script: createScript(doc.id, id) };
}
