import type { Id, IsoDate } from "@/domain/common";
import type { ChoiceRecord, Consequences, GameState } from "@/engine/narrative/types";
import type { Relationships } from "@/engine/relationships";
import type { StatValues } from "@/engine/stats";
import { parseSaveRecord } from "./serialize";
import type { SaveRecord } from "./types";

/**
 * Correspondance entre une sauvegarde et la table `story_progress`
 * (supabase/migrations). Les appels réseau sont dans supabase-repository.ts.
 */
export const STORY_PROGRESS_TABLE = "story_progress";
export const STORY_PROGRESS_BACKUPS_TABLE = "story_progress_backups";
export const SAVE_STORY_PROGRESS_RPC = "save_story_progress";

export interface StoryProgressRow {
  player_id: Id;
  story_id: Id;
  format_version: number;
  revision: number;
  current_chapter_id: Id | null;
  current_scene_id: Id | null;
  completed_chapter_ids: Id[];
  endings_reached: Id[];
  // Copies interrogeables du contenu de `checkpoint`, recalculées par la base.
  choices: ChoiceRecord[];
  relationships: Relationships;
  stats: StatValues;
  unlocked_scenes: Id[];
  checkpoint: GameState | null;
  chapter_entries: Record<Id, Consequences>;
  updated_at: IsoDate;
  saved_at: IsoDate;
}

/** Champs transmis par le client. La base fixe le propriétaire, la révision et les copies. */
export type StoryProgressPayload = Pick<
  StoryProgressRow,
  "format_version" | "current_chapter_id" | "current_scene_id" | "completed_chapter_ids" | "endings_reached" | "checkpoint" | "chapter_entries" | "updated_at"
>;

export function toProgressRow(record: SaveRecord): StoryProgressRow {
  const p = record.progress;
  return {
    player_id: record.playerId,
    story_id: record.storyId,
    format_version: record.formatVersion,
    revision: record.revision,
    current_chapter_id: p.currentChapterId,
    current_scene_id: p.currentSceneId,
    completed_chapter_ids: p.completedChapterIds,
    endings_reached: p.endingsReached,
    choices: p.checkpoint?.history ?? [],
    relationships: p.checkpoint?.relationships ?? {},
    stats: p.checkpoint?.stats ?? {},
    unlocked_scenes: p.checkpoint?.unlockedScenes ?? [],
    checkpoint: p.checkpoint,
    chapter_entries: p.chapterEntries,
    updated_at: p.updatedAt,
    saved_at: record.savedAt,
  };
}

export function toProgressPayload(record: SaveRecord): StoryProgressPayload {
  const { format_version, current_chapter_id, current_scene_id, completed_chapter_ids, endings_reached, checkpoint, chapter_entries, updated_at } = toProgressRow(record);
  return { format_version, current_chapter_id, current_scene_id, completed_chapter_ids, endings_reached, checkpoint, chapter_entries, updated_at };
}

/** PostgreSQL renvoie « +00:00 » : on uniformise au format ISO de JavaScript. */
function normalizeDate(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const time = Date.parse(value);
  return Number.isNaN(time) ? value : new Date(time).toISOString();
}

export function fromProgressRow(row: StoryProgressRow): SaveRecord | null {
  if (!row || typeof row !== "object") return null;
  return parseSaveRecord({
    formatVersion: row.format_version,
    playerId: row.player_id,
    storyId: row.story_id,
    revision: row.revision,
    savedAt: normalizeDate(row.saved_at),
    progress: {
      storyId: row.story_id,
      currentChapterId: row.current_chapter_id,
      currentSceneId: row.current_scene_id,
      completedChapterIds: row.completed_chapter_ids,
      checkpoint: row.checkpoint,
      chapterEntries: row.chapter_entries,
      endingsReached: row.endings_reached,
      updatedAt: normalizeDate(row.updated_at),
    },
  });
}
