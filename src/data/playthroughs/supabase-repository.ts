import type { SupabaseClient } from "@supabase/supabase-js";
import type { Id } from "@/domain/common";
import { newWriteId } from "@/data/progress/compare";
import { RemoteProgressError } from "@/data/progress/supabase-repository";
import {
  ADVANCE_PLAYTHROUGH_RPC,
  APPLY_PLAYTHROUGH_CHOICE_RPC,
  CONTINUE_PLAYTHROUGH_RPC,
  CREATE_PLAYTHROUGH_RPC,
  fromPlaythroughSnapshot,
  PLAYTHROUGH_CHOICES_TABLE,
  PLAYTHROUGH_EVENTS_TABLE,
  PLAYTHROUGH_KNOWLEDGE_TABLE,
  PLAYTHROUGH_VARIABLES_TABLE,
  STORY_PLAYTHROUGHS_TABLE,
  type PlaythroughChoiceRow,
  type PlaythroughEventRow,
  type PlaythroughKnowledgeRow,
  type PlaythroughSnapshot,
  type PlaythroughVariableRow,
  type StoryPlaythroughRow,
} from "./supabase-mapping";
import type { PlaythroughRejectReason, PlaythroughRepository, PlaythroughResult, PlaythroughSetup, StoryPlaythrough } from "./types";

function asReason(value: string | undefined): PlaythroughRejectReason {
  if (value === "illegal_choice" || value === "illegal_advance" || value === "archived" || value === "not_chapter_end" || value === "no_next_chapter") {
    return value;
  }
  return "unavailable";
}

/**
 * Parties liées au compte. Les choix passent par `apply_playthrough_choice` :
 * le client n'envoie que l'identifiant de la partie et de l'option.
 */
export function createSupabasePlaythroughRepository(client: SupabaseClient): PlaythroughRepository {
  async function assertSession(playerId: Id) {
    const { data, error } = await client.auth.getSession();
    if (error) throw new RemoteProgressError(error.message, error.code);
    if (data.session?.user.id !== playerId) throw new RemoteProgressError("player_mismatch", "42501");
  }

  async function children(playthroughId: Id) {
    const [choices, variables, events, knowledge] = await Promise.all([
      client.from(PLAYTHROUGH_CHOICES_TABLE).select("*").eq("playthrough_id", playthroughId).order("id"),
      client.from(PLAYTHROUGH_VARIABLES_TABLE).select("*").eq("playthrough_id", playthroughId),
      client.from(PLAYTHROUGH_EVENTS_TABLE).select("*").eq("playthrough_id", playthroughId),
      client.from(PLAYTHROUGH_KNOWLEDGE_TABLE).select("*").eq("playthrough_id", playthroughId),
    ]);
    for (const result of [choices, variables, events, knowledge]) {
      if (result.error) throw new RemoteProgressError(result.error.message, result.error.code);
    }
    return {
      choices: (choices.data ?? []) as PlaythroughChoiceRow[],
      variables: (variables.data ?? []) as PlaythroughVariableRow[],
      events: (events.data ?? []) as PlaythroughEventRow[],
      knowledge: (knowledge.data ?? []) as PlaythroughKnowledgeRow[],
    };
  }

  function parse(row: StoryPlaythroughRow, parts: Awaited<ReturnType<typeof children>>, playerId: Id): StoryPlaythrough {
    const record = fromPlaythroughSnapshot({ playthrough: row, ...parts }, playerId);
    if (!record) throw new RemoteProgressError("unreadable_playthrough");
    return record;
  }

  async function rpc(name: string, args: Record<string, unknown>, playerId: Id): Promise<PlaythroughResult> {
    try {
      await assertSession(playerId);
      const { data, error } = await client.rpc(name, args);
      if (error) {
        if (error.code && !error.code.startsWith("PGRST3") && error.code !== "42501") console.warn("Partie refusée :", error.code, error.message);
        return { ok: false, reason: "unavailable", playthrough: null };
      }
      const snapshot = data as PlaythroughSnapshot;
      const playthrough = snapshot?.playthrough ? fromPlaythroughSnapshot(snapshot, playerId) : null;
      if (snapshot?.status === "rejected") return { ok: false, reason: asReason(snapshot.reason), playthrough };
      if (!playthrough) return { ok: false, reason: "unavailable", playthrough: null };
      const status = snapshot.status === "created" || snapshot.status === "advanced" || snapshot.status === "continued" ? snapshot.status : "applied";
      return { ok: true, status, playthrough };
    } catch {
      return { ok: false, reason: "unavailable", playthrough: null };
    }
  }

  return {
    scope: "account",
    async list(playerId, storyId) {
      await assertSession(playerId);
      let query = client.from(STORY_PLAYTHROUGHS_TABLE).select("*").eq("player_id", playerId).order("updated_at", { ascending: false });
      if (storyId) query = query.eq("story_id", storyId);
      const { data, error } = await query;
      if (error) throw new RemoteProgressError(error.message, error.code);
      const rows = (data ?? []) as StoryPlaythroughRow[];
      return Promise.all(rows.map(async (row) => parse(row, await children(row.id), playerId)));
    },
    async load(playerId, playthroughId) {
      await assertSession(playerId);
      const { data, error } = await client.from(STORY_PLAYTHROUGHS_TABLE).select("*").eq("id", playthroughId).eq("player_id", playerId).maybeSingle();
      if (error) throw new RemoteProgressError(error.message, error.code);
      if (!data) return null;
      return parse(data as StoryPlaythroughRow, await children(playthroughId), playerId);
    },
    async active(playerId, storyId) {
      await assertSession(playerId);
      const { data, error } = await client
        .from(STORY_PLAYTHROUGHS_TABLE)
        .select("*")
        .eq("player_id", playerId)
        .eq("story_id", storyId)
        .eq("status", "active")
        .maybeSingle();
      if (error) throw new RemoteProgressError(error.message, error.code);
      if (!data) return null;
      const row = data as StoryPlaythroughRow;
      return parse(row, await children(row.id), playerId);
    },
    create(playerId, storyId, setup: PlaythroughSetup = {}) {
      return rpc(CREATE_PLAYTHROUGH_RPC, { p_story_id: storyId, p_setup: setup.playerName ? { playerName: setup.playerName } : {} }, playerId);
    },
    applyChoice(playerId, playthroughId, choiceId, writeId) {
      return rpc(APPLY_PLAYTHROUGH_CHOICE_RPC, { p_playthrough_id: playthroughId, p_choice_id: choiceId, p_write_id: writeId ?? newWriteId() }, playerId);
    },
    advance(playerId, playthroughId, writeId) {
      return rpc(ADVANCE_PLAYTHROUGH_RPC, { p_playthrough_id: playthroughId, p_write_id: writeId ?? newWriteId() }, playerId);
    },
    continueChapter(playerId, playthroughId, writeId) {
      return rpc(CONTINUE_PLAYTHROUGH_RPC, { p_playthrough_id: playthroughId, p_write_id: writeId ?? newWriteId() }, playerId);
    },
  };
}
