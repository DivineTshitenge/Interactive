import { SAVE_FORMAT_VERSION, type SaveRecord } from "./types";

type Dict = Record<string, unknown>;

const isDict = (v: unknown): v is Dict => typeof v === "object" && v !== null && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === "string";
const isNullableString = (v: unknown) => v === null || isString(v);
const isStringList = (v: unknown) => Array.isArray(v) && v.every(isString);
const isDictOf = (v: unknown, check: (x: unknown) => boolean) => isDict(v) && Object.values(v).every(check);
const isNumbers = (v: unknown) => isDictOf(v, (x) => typeof x === "number" && Number.isFinite(x));

const isVariableValue = (x: unknown) =>
  typeof x === "boolean" || typeof x === "string" || (typeof x === "number" && Number.isFinite(x));

function isKnowledge(v: unknown): boolean {
  return isDict(v) && isString(v.characterId) && isString(v.factId) && ["witnessed", "told", "present"].includes(v.source as string);
}

function isConsequences(v: unknown): v is Dict {
  return (
    isDict(v) &&
    isDictOf(v.flags, (x) => typeof x === "boolean") &&
    isNumbers(v.stats) &&
    isDictOf(v.relationships, isNumbers) &&
    isStringList(v.unlockedScenes) &&
    isStringList(v.visitedScenes) &&
    isStringList(v.closedPaths) &&
    Array.isArray(v.history) &&
    v.history.every((h) => isDict(h) && [h.chapterId, h.sceneId, h.nodeId, h.choiceId].every(isString)) &&
    (v.playerName === undefined || isString(v.playerName)) &&
    (v.outfits === undefined || isDict(v.outfits)) &&
    (v.variables === undefined || isDictOf(v.variables, isVariableValue)) &&
    (v.events === undefined || isStringList(v.events)) &&
    (v.knowledge === undefined || (Array.isArray(v.knowledge) && v.knowledge.every(isKnowledge)))
  );
}

function isGameState(v: unknown): boolean {
  return (
    isConsequences(v) &&
    [v.storyId, v.chapterId, v.sceneId].every(isString) &&
    isNullableString(v.nodeId) &&
    isNullableString(v.endingId) &&
    ["playing", "chapter_end", "story_end"].includes(v.status as string) &&
    (v.lookChosenFor === undefined || isString(v.lookChosenFor)) &&
    (v.stage === null || (isDict(v.stage) && isString(v.stage.background) && Array.isArray(v.stage.characters)))
  );
}

/** Valide une sauvegarde lue depuis un support non fiable. Renvoie `null` si elle est inutilisable. */
export function parseSaveRecord(value: unknown): SaveRecord | null {
  if (!isDict(value) || value.formatVersion !== SAVE_FORMAT_VERSION) return null;
  const p = value.progress;
  const valid =
    isString(value.playerId) &&
    isString(value.storyId) &&
    Number.isInteger(value.revision) &&
    isString(value.savedAt) &&
    isDict(p) &&
    p.storyId === value.storyId &&
    isNullableString(p.currentChapterId) &&
    isNullableString(p.currentSceneId) &&
    isStringList(p.completedChapterIds) &&
    isStringList(p.endingsReached) &&
    isDictOf(p.chapterEntries, isConsequences) &&
    isString(p.updatedAt) &&
    (p.checkpoint === null || (isGameState(p.checkpoint) && (p.checkpoint as Dict).storyId === value.storyId));
  return valid ? (value as unknown as SaveRecord) : null;
}

export function deserializeSave(raw: string | null): SaveRecord | null {
  if (!raw) return null;
  try {
    return parseSaveRecord(JSON.parse(raw));
  } catch {
    return null;
  }
}
