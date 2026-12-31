import type { Id } from "@/domain/common";
import type { KeyValueStorage } from "@/services/platform";
import { deserializeSave } from "./serialize";
import { SAVE_FORMAT_VERSION, type ProgressRepository, type SaveRecord } from "./types";

export const LOCAL_SAVE_PREFIX = "is:save:";

const playerPrefix = (playerId: Id) => `${LOCAL_SAVE_PREFIX}${encodeURIComponent(playerId)}:`;
const saveKey = (playerId: Id, storyId: Id) => `${playerPrefix(playerId)}${encodeURIComponent(storyId)}`;

/** Sauvegardes sur l'appareil : une clé par joueur et par histoire. */
export function createLocalProgressRepository(storage: KeyValueStorage, clock: () => string = () => new Date().toISOString()): ProgressRepository {
  const read = (playerId: Id, storyId: Id) => {
    const record = deserializeSave(storage.get(saveKey(playerId, storyId)));
    return record && record.playerId === playerId && record.storyId === storyId ? record : null;
  };

  return {
    scope: "device",
    async list(playerId) {
      return storage
        .keys(playerPrefix(playerId))
        .map((key) => deserializeSave(storage.get(key)))
        .filter((r): r is SaveRecord => r !== null && r.playerId === playerId)
        .sort((a, b) => b.progress.updatedAt.localeCompare(a.progress.updatedAt));
    },
    async load(playerId, storyId) {
      return read(playerId, storyId);
    },
    async save(playerId, progress, expectedRevision) {
      const current = read(playerId, progress.storyId);
      const revision = current?.revision ?? 0;
      if (expectedRevision !== undefined && expectedRevision !== revision) return { ok: false, reason: "conflict", current };

      const record: SaveRecord = { formatVersion: SAVE_FORMAT_VERSION, playerId, storyId: progress.storyId, revision: revision + 1, savedAt: clock(), progress };
      const key = saveKey(playerId, progress.storyId);
      const raw = JSON.stringify(record);
      storage.set(key, raw);
      return storage.get(key) === raw ? { ok: true, record } : { ok: false, reason: "unavailable" };
    },
    async remove(playerId, storyId) {
      storage.remove(saveKey(playerId, storyId));
    },
  };
}
