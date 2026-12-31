import type { Id, IsoDate } from "@/domain/common";
import type { Effect, GameState, KnowledgeRecord, PlayStatus, StoryVariableKind, StoryVariableValue } from "@/engine/narrative/types";
import type { PlaythroughChoice, PlaythroughStatus, PlaythroughVariable, PlaythroughVariableSlot, StoryPlaythrough } from "./types";

export const STORY_PLAYTHROUGHS_TABLE = "story_playthroughs";
export const PLAYTHROUGH_CHOICES_TABLE = "playthrough_choices";
export const PLAYTHROUGH_VARIABLES_TABLE = "playthrough_variables";
export const PLAYTHROUGH_EVENTS_TABLE = "playthrough_events";
export const PLAYTHROUGH_KNOWLEDGE_TABLE = "playthrough_knowledge";
export const CREATE_PLAYTHROUGH_RPC = "create_story_playthrough";
export const APPLY_PLAYTHROUGH_CHOICE_RPC = "apply_playthrough_choice";
export const ADVANCE_PLAYTHROUGH_RPC = "advance_playthrough";
export const CONTINUE_PLAYTHROUGH_RPC = "continue_playthrough";

export interface StoryPlaythroughRow {
  id: Id;
  player_id: Id;
  story_id: Id;
  status: PlaythroughStatus;
  current_chapter_id: Id | null;
  current_scene_id: Id | null;
  current_node_id: Id | null;
  play_status: PlayStatus;
  ending_id: Id | null;
  revision: number;
  unlocked_scenes: Id[];
  visited_scenes: Id[];
  closed_paths: Id[];
  completed_chapter_ids: Id[];
  player_name: string | null;
  stage_background: string | null;
  stage_character_ids: Id[];
  last_write_id: Id | null;
  created_at: IsoDate;
  updated_at: IsoDate;
  saved_at: IsoDate;
}

export interface PlaythroughChoiceRow {
  id: number;
  playthrough_id: Id;
  decided_at: IsoDate;
  chapter_id: Id;
  scene_id: Id;
  node_id: Id;
  option_id: Id;
  applied_effects: Effect[];
}

export interface PlaythroughVariableRow {
  playthrough_id: Id;
  slot: PlaythroughVariableSlot;
  key: Id;
  value_kind: StoryVariableKind;
  value_number: number | null;
  value_boolean: boolean | null;
  value_text: string | null;
  character_id: string;
}

export interface PlaythroughEventRow {
  playthrough_id: Id;
  event_id: Id;
  occurred_at: IsoDate;
}

export interface PlaythroughKnowledgeRow {
  playthrough_id: Id;
  character_id: Id;
  fact_id: Id;
  source: KnowledgeRecord["source"];
  learned_at: IsoDate;
}

export interface PlaythroughSnapshot {
  status?: string;
  reason?: string;
  playthrough: StoryPlaythroughRow;
  choices: PlaythroughChoiceRow[];
  variables: PlaythroughVariableRow[];
  events: PlaythroughEventRow[];
  knowledge: PlaythroughKnowledgeRow[];
}

function normalizeDate(value: unknown): IsoDate {
  if (typeof value !== "string") return new Date().toISOString();
  const time = Date.parse(value);
  return Number.isNaN(time) ? value : new Date(time).toISOString();
}

function variableValue(row: PlaythroughVariableRow): StoryVariableValue {
  if (row.value_kind === "number") return row.value_number ?? 0;
  if (row.value_kind === "boolean") return row.value_boolean ?? false;
  return row.value_text ?? "";
}

export function gameStateFromParts(
  row: StoryPlaythroughRow,
  choices: PlaythroughChoiceRow[],
  variables: PlaythroughVariableRow[],
  events: PlaythroughEventRow[],
  knowledge: PlaythroughKnowledgeRow[],
): GameState {
  const flags: Record<string, boolean> = {};
  const stats: Record<string, number> = {};
  const storyVars: Record<string, StoryVariableValue> = {};
  const relationships: GameState["relationships"] = {};
  for (const rowVar of variables) {
    if (rowVar.slot === "flag" && typeof variableValue(rowVar) === "boolean") flags[rowVar.key] = variableValue(rowVar) as boolean;
    else if (rowVar.slot === "stat" && typeof variableValue(rowVar) === "number") stats[rowVar.key] = variableValue(rowVar) as number;
    else if (rowVar.slot === "variable") storyVars[rowVar.key] = variableValue(rowVar);
    else if (rowVar.slot === "relationship" && rowVar.character_id) {
      relationships[rowVar.character_id] ??= {};
      relationships[rowVar.character_id][rowVar.key] = typeof variableValue(rowVar) === "number" ? (variableValue(rowVar) as number) : 0;
    }
  }
  const state: GameState = {
    storyId: row.story_id,
    chapterId: row.current_chapter_id ?? "",
    sceneId: row.current_scene_id ?? "",
    nodeId: row.current_node_id,
    status: row.play_status,
    endingId: row.ending_id,
    flags,
    stats,
    relationships,
    unlockedScenes: row.unlocked_scenes ?? [],
    visitedScenes: row.visited_scenes ?? [],
    closedPaths: row.closed_paths ?? [],
    history: [...choices]
      .sort((a, b) => a.id - b.id)
      .map((c) => ({ chapterId: c.chapter_id, sceneId: c.scene_id, nodeId: c.node_id, choiceId: c.option_id })),
    stage: {
      background: row.stage_background ?? "",
      characters: (row.stage_character_ids ?? []).map((characterId) => ({ characterId, position: "center" as const })),
    },
  };
  if (row.player_name) state.playerName = row.player_name;
  if (Object.keys(storyVars).length) state.variables = storyVars;
  if (events.length) state.events = events.map((e) => e.event_id);
  if (knowledge.length) {
    state.knowledge = knowledge.map((k) => ({ characterId: k.character_id, factId: k.fact_id, source: k.source }));
  }
  return state;
}

export function fromPlaythroughSnapshot(snapshot: PlaythroughSnapshot, playerId: Id): StoryPlaythrough | null {
  const row = snapshot.playthrough;
  if (!row || row.player_id !== playerId) return null;
  const choices = snapshot.choices ?? [];
  const variables = snapshot.variables ?? [];
  const events = snapshot.events ?? [];
  const knowledge = snapshot.knowledge ?? [];
  const mappedChoices: PlaythroughChoice[] = [...choices]
    .sort((a, b) => a.id - b.id)
    .map((c) => ({
      chapterId: c.chapter_id,
      sceneId: c.scene_id,
      nodeId: c.node_id,
      optionId: c.option_id,
      decidedAt: normalizeDate(c.decided_at),
      appliedEffects: Array.isArray(c.applied_effects) ? c.applied_effects : [],
    }));
  const mappedVariables: PlaythroughVariable[] = variables.map((v) => ({
    slot: v.slot,
    key: v.key,
    kind: v.value_kind,
    value: variableValue(v),
    ...(v.character_id ? { characterId: v.character_id } : {}),
  }));
  return {
    id: row.id,
    playerId: row.player_id,
    storyId: row.story_id,
    status: row.status,
    revision: row.revision,
    savedAt: normalizeDate(row.saved_at),
    updatedAt: normalizeDate(row.updated_at),
    completedChapterIds: row.completed_chapter_ids ?? [],
    choices: mappedChoices,
    variables: mappedVariables,
    events: events.map((e) => e.event_id),
    knowledge: knowledge.map((k) => ({ characterId: k.character_id, factId: k.fact_id, source: k.source })),
    state: gameStateFromParts(row, choices, variables, events, knowledge),
  };
}
