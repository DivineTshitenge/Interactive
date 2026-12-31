import type { Id, IsoDate } from "@/domain/common";
import type { StoryProgress } from "@/engine/progression";
import type { KeyValueStorage } from "@/services/platform";
import { hasAllEndings, keepWithEndings, newWriteId, samePlaythrough } from "./compare";
import { createLocalProgressRepository, LOCAL_SAVE_PREFIX } from "./local-repository";
import { parseSaveRecord } from "./serialize";
import type { SyncedProgressRepository } from "./sync-repository";
import { LOCAL_PLAYER_ID, type ProgressRepository, type SaveRecord } from "./types";

/** Préfixe des copies faites avant de quitter un compte invité. */
export const GUEST_STASH_PREFIX = "stash-";
const ARCHIVE_PREFIX = "is:archive:";

export type MigrationKind = "new" | "identical" | "conflict";
export type MigrationChoice = "local" | "remote";

export interface MigrationItem {
  key: string;
  storyId: Id;
  source: "device" | "guest";
  kind: MigrationKind;
  local: SaveRecord;
  remote: SaveRecord | null;
  /** Version la plus récente d'après les dates. Simple indication : le joueur choisit. */
  newer: MigrationChoice;
}

export interface LocalArchive {
  id: string;
  archivedAt: IsoDate;
  origin: "device" | "guest" | "conflict";
  record: SaveRecord;
}

export type MigrationOutcome = "done" | "changed" | "unavailable";

export function compareProgress(local: StoryProgress, remote: StoryProgress | null): MigrationKind {
  if (!remote) return "new";
  return samePlaythrough(local, remote) ? "identical" : "conflict";
}

export function createMigrationService(deps: {
  storage: KeyValueStorage;
  remote: ProgressRepository;
  synced: SyncedProgressRepository;
  clock?: () => string;
}) {
  const { storage, remote, synced, clock = () => new Date().toISOString() } = deps;
  const local = createLocalProgressRepository(storage, clock);
  const archivePrefix = (playerId: Id) => `${ARCHIVE_PREFIX}${encodeURIComponent(playerId)}:`;

  function sources(playerId: Id): Id[] {
    const ids = new Set(storage.keys(LOCAL_SAVE_PREFIX).map((k) => decodeURIComponent(k.slice(LOCAL_SAVE_PREFIX.length).split(":")[0])));
    return [...ids].filter((id) => id === LOCAL_PLAYER_ID || (id.startsWith(GUEST_STASH_PREFIX) && id !== GUEST_STASH_PREFIX + playerId));
  }

  async function localRecords(playerId: Id) {
    return (await Promise.all(sources(playerId).map((id) => local.list(id)))).flat();
  }

  function archive(playerId: Id, record: SaveRecord, origin: LocalArchive["origin"]): boolean {
    const entry: LocalArchive = { id: newWriteId(), archivedAt: clock(), origin, record };
    const key = archivePrefix(playerId) + entry.id;
    const raw = JSON.stringify(entry);
    storage.set(key, raw);
    return storage.get(key) === raw;
  }

  return {
    archive,

    async hasLocal(playerId: Id) {
      return (await localRecords(playerId)).length > 0;
    },

    /** Met de côté les parties d'un invité avant qu'il ne quitte sa session. */
    async stashGuest(guestId: Id, records: SaveRecord[]): Promise<boolean> {
      const target = GUEST_STASH_PREFIX + guestId;
      for (const record of records) {
        if (!(await local.save(target, record.progress)).ok) return false;
      }
      return true;
    },
    async dropStash(guestId: Id) {
      const target = GUEST_STASH_PREFIX + guestId;
      for (const record of await local.list(target)) await local.remove(target, record.storyId);
    },

    /** Détecte les sauvegardes locales et les compare à celles du compte. N'écrit rien. */
    async plan(playerId: Id): Promise<MigrationItem[]> {
      const records = await localRecords(playerId);
      if (records.length === 0) return [];
      await synced.flush(playerId);
      const server = await remote.list(playerId);
      return records.map((record) => {
        const other = server.find((r) => r.storyId === record.storyId) ?? null;
        return {
          key: `${record.playerId}/${record.storyId}`,
          storyId: record.storyId,
          source: record.playerId === LOCAL_PLAYER_ID ? "device" : "guest",
          kind: compareProgress(record.progress, other?.progress ?? null),
          local: record,
          remote: other,
          newer: other && Date.parse(other.progress.updatedAt) >= Date.parse(record.progress.updatedAt) ? "remote" : "local",
        };
      });
    },

    /**
     * Applique le choix du joueur. La copie locale n'est retirée qu'après
     * confirmation du serveur et archivage sur l'appareil.
     */
    async apply(playerId: Id, item: MigrationItem, choice: MigrationChoice): Promise<MigrationOutcome> {
      const current = await local.load(item.local.playerId, item.storyId);
      if (!current || current.revision !== item.local.revision) return "changed";

      const mine = current.progress;
      const theirs = item.remote?.progress ?? null;
      let next: StoryProgress | null = null;
      if (!theirs || (choice === "local" && item.kind === "conflict")) next = keepWithEndings(mine, theirs);
      else if (!hasAllEndings(theirs, mine)) next = keepWithEndings(theirs, mine);

      if (next) {
        const result = await synced.replace(playerId, next, item.remote?.revision ?? 0, "migration");
        if (!result.ok) return result.reason === "conflict" ? "changed" : "unavailable";
      } else {
        // Rien à écrire, mais la comparaison doit rester exacte.
        try {
          if ((await remote.load(playerId, item.storyId))?.revision !== item.remote?.revision) return "changed";
        } catch {
          return "unavailable";
        }
      }

      if (!archive(playerId, current, item.source)) return "unavailable";
      await local.remove(current.playerId, current.storyId);
      return "done";
    },

    listArchives(playerId: Id): LocalArchive[] {
      return storage
        .keys(archivePrefix(playerId))
        .flatMap((key) => {
          try {
            const entry = JSON.parse(storage.get(key) ?? "") as LocalArchive;
            return parseSaveRecord(entry.record) ? [entry] : [];
          } catch {
            return [];
          }
        })
        .sort((a, b) => b.archivedAt.localeCompare(a.archivedAt));
    },

    /** Restaure une copie ; la version remplacée est archivée sur le serveur. */
    async restore(playerId: Id, record: SaveRecord): Promise<MigrationOutcome> {
      try {
        await synced.flush(playerId);
        const current = await remote.load(playerId, record.storyId);
        const progress = { ...keepWithEndings(record.progress, current?.progress ?? null), updatedAt: clock() };
        const result = await synced.replace(playerId, progress, current?.revision ?? 0, "restore");
        return result.ok ? "done" : result.reason === "conflict" ? "changed" : "unavailable";
      } catch {
        return "unavailable";
      }
    },

    /** Tranche un conflit de synchronisation en gardant une copie de la version écartée. */
    async resolveConflict(playerId: Id, storyId: Id, keep: MigrationChoice): Promise<MigrationOutcome> {
      const conflict = synced.status(playerId).conflicts.find((c) => c.storyId === storyId);
      if (!conflict) return "changed";
      if (keep === "remote" && conflict.remote && !archive(playerId, conflict.local, "conflict")) return "unavailable";
      const result = await synced.resolveConflict(playerId, storyId, keep);
      return result.ok ? "done" : result.reason === "conflict" ? "changed" : "unavailable";
    },
  };
}

export type MigrationService = ReturnType<typeof createMigrationService>;
