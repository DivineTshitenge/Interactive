import type { SupabaseClient } from "@supabase/supabase-js";
import type { Id, IsoDate } from "@/domain/common";
import { newWriteId } from "./compare";
import {
  fromProgressRow, SAVE_STORY_PROGRESS_RPC, STORY_PROGRESS_BACKUPS_TABLE, STORY_PROGRESS_TABLE,
  toProgressPayload, type StoryProgressRow,
} from "./supabase-mapping";
import { SAVE_FORMAT_VERSION, type ProgressRepository, type SaveOptions, type SaveRecord } from "./types";

export interface ProgressBackup {
  id: number;
  storyId: Id;
  reason: NonNullable<SaveOptions["backup"]>;
  createdAt: IsoDate;
  record: SaveRecord;
}

export interface RemoteProgressRepository extends ProgressRepository {
  listBackups(playerId: Id): Promise<ProgressBackup[]>;
}

export class RemoteProgressError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
    this.name = "RemoteProgressError";
  }
}

/**
 * Sauvegardes dans Supabase. Les règles RLS limitent chaque requête aux lignes
 * du joueur connecté ; l'écriture passe par une fonction SQL atomique.
 */
export function createSupabaseProgressRepository(client: SupabaseClient): RemoteProgressRepository {
  // Sans session valide, la requête partirait en visiteur : on préfère échouer.
  async function assertSession(playerId: Id) {
    const { data, error } = await client.auth.getSession();
    if (error) throw new RemoteProgressError(error.message, error.code);
    if (data.session?.user.id !== playerId) throw new RemoteProgressError("player_mismatch", "42501");
  }

  function parse(row: StoryProgressRow, playerId: Id): SaveRecord {
    const record = fromProgressRow(row);
    // Une ligne illisible ne doit pas passer pour une absence de sauvegarde.
    if (!record || record.playerId !== playerId) throw new RemoteProgressError("unreadable_save");
    return record;
  }

  async function load(playerId: Id, storyId: Id) {
    await assertSession(playerId);
    const { data, error } = await client.from(STORY_PROGRESS_TABLE).select("*").eq("player_id", playerId).eq("story_id", storyId).maybeSingle();
    if (error) throw new RemoteProgressError(error.message, error.code);
    return data ? parse(data as StoryProgressRow, playerId) : null;
  }

  return {
    scope: "account",
    async list(playerId) {
      await assertSession(playerId);
      const { data, error, count } = await client
        .from(STORY_PROGRESS_TABLE)
        .select("*", { count: "exact" })
        .eq("player_id", playerId)
        .order("updated_at", { ascending: false });
      if (error) throw new RemoteProgressError(error.message, error.code);
      const rows = (data ?? []) as StoryProgressRow[];
      if (count !== null && count > rows.length) throw new RemoteProgressError("truncated_list");
      return rows.map((row) => parse(row, playerId));
    },
    load,
    async save(playerId, progress, expectedRevision, options = {}) {
      try {
        await assertSession(playerId);
        const expected = expectedRevision ?? (await load(playerId, progress.storyId))?.revision ?? 0;
        const payload = toProgressPayload({
          formatVersion: SAVE_FORMAT_VERSION, playerId, storyId: progress.storyId, revision: expected + 1, savedAt: progress.updatedAt, progress,
        });
        const { data, error } = await client.rpc(SAVE_STORY_PROGRESS_RPC, {
          p_player_id: playerId,
          p_story_id: progress.storyId,
          p_expected_revision: expected,
          p_write_id: options.writeId ?? newWriteId(),
          p_data: payload,
          p_backup_reason: options.backup ?? null,
        });
        if (error) {
          if (error.code && !error.code.startsWith("PGRST3") && error.code !== "42501") console.warn("Sauvegarde refusée :", error.code, error.message);
          return { ok: false, reason: "unavailable" };
        }
        const result = data as { status: "saved" | "conflict"; record: StoryProgressRow | null };
        const record = result.record ? parse(result.record, playerId) : null;
        if (result.status === "saved" && record) return { ok: true, record };
        if (result.status === "conflict") return { ok: false, reason: "conflict", current: record };
        return { ok: false, reason: "unavailable" };
      } catch {
        return { ok: false, reason: "unavailable" };
      }
    },
    async remove() {
      throw new RemoteProgressError("La suppression d'une sauvegarde de compte n'est pas autorisée depuis l'application.");
    },
    async listBackups(playerId) {
      await assertSession(playerId);
      const { data, error } = await client
        .from(STORY_PROGRESS_BACKUPS_TABLE)
        .select("id, story_id, reason, created_at, snapshot")
        .eq("player_id", playerId)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw new RemoteProgressError(error.message, error.code);
      return (data ?? []).flatMap((row) => {
        const record = fromProgressRow(row.snapshot as StoryProgressRow);
        return record ? [{ id: row.id as number, storyId: row.story_id as Id, reason: row.reason, createdAt: row.created_at as IsoDate, record }] : [];
      });
    },
  };
}
