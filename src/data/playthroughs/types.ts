import type { Id, IsoDate } from "@/domain/common";
import type { Effect, GameState, KnowledgeRecord, PlayStatus, StoryVariableKind, StoryVariableValue } from "@/engine/narrative/types";

export type PlaythroughStatus = "active" | "archived";

export type PlaythroughVariableSlot = "variable" | "stat" | "flag" | "relationship";

export interface PlaythroughChoice {
  chapterId: Id;
  sceneId: Id;
  nodeId: Id;
  optionId: Id;
  decidedAt: IsoDate;
  appliedEffects: Effect[];
}

export interface PlaythroughVariable {
  slot: PlaythroughVariableSlot;
  key: Id;
  kind: StoryVariableKind;
  value: StoryVariableValue;
  characterId?: Id;
}

/** Partie autonome : relations, souvenirs et position ne sont pas partagés. */
export interface StoryPlaythrough {
  id: Id;
  playerId: Id;
  storyId: Id;
  status: PlaythroughStatus;
  revision: number;
  savedAt: IsoDate;
  updatedAt: IsoDate;
  completedChapterIds: Id[];
  choices: PlaythroughChoice[];
  variables: PlaythroughVariable[];
  events: Id[];
  knowledge: KnowledgeRecord[];
  state: GameState;
}

export type PlaythroughActionStatus = "created" | "applied" | "advanced" | "continued" | "rejected";

export type PlaythroughRejectReason =
  | "illegal_choice"
  | "illegal_advance"
  | "archived"
  | "not_chapter_end"
  | "no_next_chapter"
  | "unavailable";

export type PlaythroughResult =
  | { ok: true; status: Exclude<PlaythroughActionStatus, "rejected">; playthrough: StoryPlaythrough }
  | { ok: false; reason: PlaythroughRejectReason; playthrough: StoryPlaythrough | null };

export interface PlaythroughSetup {
  playerName?: string;
}

export interface PlaythroughRepository {
  readonly scope: "device" | "account";
  list(playerId: Id, storyId?: Id): Promise<StoryPlaythrough[]>;
  load(playerId: Id, playthroughId: Id): Promise<StoryPlaythrough | null>;
  active(playerId: Id, storyId: Id): Promise<StoryPlaythrough | null>;
  create(playerId: Id, storyId: Id, options?: PlaythroughSetup): Promise<PlaythroughResult>;
  applyChoice(playerId: Id, playthroughId: Id, choiceId: Id, writeId?: Id): Promise<PlaythroughResult>;
  advance(playerId: Id, playthroughId: Id, writeId?: Id): Promise<PlaythroughResult>;
  continueChapter(playerId: Id, playthroughId: Id, writeId?: Id): Promise<PlaythroughResult>;
}

export function playthroughPosition(playthrough: StoryPlaythrough): { chapterId: Id; sceneId: Id; nodeId: Id | null; status: PlayStatus } {
  return {
    chapterId: playthrough.state.chapterId,
    sceneId: playthrough.state.sceneId,
    nodeId: playthrough.state.nodeId,
    status: playthrough.state.status,
  };
}
