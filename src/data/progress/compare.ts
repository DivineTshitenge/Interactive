import type { Id } from "@/domain/common";
import type { StoryProgress } from "@/engine/progression";

/** Sérialisation stable : PostgreSQL (jsonb) réordonne les clés. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

export function mergeEndings(...lists: (readonly Id[])[]): Id[] {
  return [...new Set(lists.flat())];
}

/** Compare le contenu joué, sans tenir compte des dates ni des fins découvertes. */
export function samePlaythrough(a: StoryProgress, b: StoryProgress): boolean {
  const core = (p: StoryProgress) =>
    stableStringify([p.storyId, p.currentChapterId, p.currentSceneId, p.completedChapterIds, p.checkpoint, p.chapterEntries]);
  return core(a) === core(b);
}

export function hasAllEndings(holder: StoryProgress, other: StoryProgress): boolean {
  return other.endingsReached.every((id) => holder.endingsReached.includes(id));
}

/** Garde la partie choisie et réunit les fins découvertes dans les deux versions. */
export function keepWithEndings(chosen: StoryProgress, other: StoryProgress | null): StoryProgress {
  return other ? { ...chosen, endingsReached: mergeEndings(chosen.endingsReached, other.endingsReached) } : chosen;
}

/** UUID v4. `crypto.randomUUID` n'existe pas en HTTP sur le réseau local. */
export function newWriteId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
