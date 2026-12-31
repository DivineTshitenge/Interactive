import type { Id } from "@/domain/common";
import type { StoryProgress } from "@/engine/progression";
import type { KeyValueStorage } from "@/services/platform";
import { hasAllEndings, keepWithEndings, mergeEndings, newWriteId, samePlaythrough, stableStringify } from "./compare";
import { parseSaveRecord } from "./serialize";
import { SAVE_FORMAT_VERSION, type ProgressRepository, type SaveOptions, type SaveRecord, type SaveResult } from "./types";

export const SYNC_PREFIX = "is:sync:";

type BackupReason = NonNullable<SaveOptions["backup"]>;

interface Entry {
  /** Version vue par le joueur. Sa `revision` est un compteur propre à l'appareil. */
  record: SaveRecord;
  /** Révision distante sur laquelle cette version s'appuie. */
  baseRevision: number;
  dirty: boolean;
  backup?: BackupReason;
  /** Envoi en cours ou dont la réponse s'est perdue. Rejoué à l'identique. */
  inflight: { writeId: string; progress: StoryProgress; backup?: BackupReason } | null;
  /** Les deux versions sont conservées jusqu'au choix du joueur. */
  conflict: { remote: SaveRecord | null } | null;
}

export interface SyncConflict {
  storyId: Id;
  local: SaveRecord;
  remote: SaveRecord | null;
}

export interface SyncStatus {
  /** Vrai si le dernier échange avec le serveur a échoué. */
  offline: boolean;
  pending: Id[];
  conflicts: SyncConflict[];
}

export interface SyncedProgressRepository extends ProgressRepository {
  status(playerId: Id): SyncStatus;
  subscribe(listener: () => void): () => void;
  /** Envoie les modifications en attente. */
  flush(playerId: Id): Promise<void>;
  resolveConflict(playerId: Id, storyId: Id, keep: "local" | "remote"): Promise<SaveResult>;
  /** Remplacement volontaire d'une sauvegarde, envoyé immédiatement. */
  replace(playerId: Id, progress: StoryProgress, expectedRevision: number, backup: BackupReason): Promise<SaveResult>;
  /** Efface le cache de l'appareil, sauf les modifications non envoyées. */
  clearSynced(playerId: Id): void;
}

interface Options {
  clock?: () => string;
  /** Exécute une tâche en exclusion mutuelle entre onglets. */
  lock?: <T>(name: string, task: () => Promise<T>) => Promise<T>;
}

const playerPrefix = (playerId: Id) => `${SYNC_PREFIX}${encodeURIComponent(playerId)}:`;
const entryKey = (playerId: Id, storyId: Id) => `${playerPrefix(playerId)}e:${encodeURIComponent(storyId)}`;
const syncedKey = (playerId: Id) => `${playerPrefix(playerId)}synced`;

function parseEntry(raw: string | null, playerId: Id): Entry | null {
  if (!raw) return null;
  try {
    const e = JSON.parse(raw) as Entry;
    const record = parseSaveRecord(e.record);
    if (!record || record.playerId !== playerId || !Number.isInteger(e.baseRevision)) return null;
    const validProgress = (p: unknown) => parseSaveRecord({ ...record, progress: p }) !== null;
    if (e.inflight && !validProgress(e.inflight.progress)) e.inflight = null;
    if (e.conflict?.remote && !parseSaveRecord(e.conflict.remote)) return null;
    return e;
  } catch {
    return null;
  }
}

/**
 * Dépôt de compte tolérant aux coupures : chaque écriture est d'abord
 * conservée sur l'appareil, puis envoyée au serveur avec contrôle de révision.
 */
export function createSyncedProgressRepository(
  remote: ProgressRepository,
  storage: KeyValueStorage,
  { clock = () => new Date().toISOString(), lock = (_name, task) => task() }: Options = {},
): SyncedProgressRepository {
  const listeners = new Set<() => void>();
  const offline = new Map<Id, boolean>();
  const flushing = new Map<Id, Promise<void>>();
  const notify = () => listeners.forEach((l) => l());

  const read = (playerId: Id, storyId: Id) => parseEntry(storage.get(entryKey(playerId, storyId)), playerId);
  const all = (playerId: Id) =>
    storage.keys(`${playerPrefix(playerId)}e:`).flatMap((key) => parseEntry(storage.get(key), playerId) ?? []);
  const write = (entry: Entry) => {
    const key = entryKey(entry.record.playerId, entry.record.storyId);
    const raw = JSON.stringify(entry);
    storage.set(key, raw);
    return storage.get(key) === raw;
  };
  const setOffline = (playerId: Id, value: boolean) => {
    if ((offline.get(playerId) ?? false) !== value) {
      offline.set(playerId, value);
      notify();
    }
  };

  const clean = (server: SaveRecord, revision: number): Entry => ({
    record: { ...server, revision }, baseRevision: server.revision, dirty: false, inflight: null, conflict: null,
  });

  /** Adopte la version distante ; le compteur local n'avance que si le contenu change. */
  const adopt = (entry: Entry | null, server: SaveRecord): Entry => {
    if (!entry) return clean(server, 1);
    return clean(server, entry.record.revision + (entry.baseRevision === server.revision ? 0 : 1));
  };

  async function push(playerId: Id, storyId: Id): Promise<boolean> {
    for (;;) {
      let entry = read(playerId, storyId);
      if (!entry || !entry.dirty || entry.conflict) return true;
      if (!entry.inflight) {
        entry = { ...entry, inflight: { writeId: newWriteId(), progress: entry.record.progress, backup: entry.backup } };
        if (!write(entry)) return false;
      }
      const sent = entry.inflight!;
      const result = await remote
        .save(playerId, sent.progress, entry.baseRevision, { writeId: sent.writeId, backup: sent.backup })
        .catch((): SaveResult => ({ ok: false, reason: "unavailable" }));
      if (!result.ok && result.reason === "unavailable") {
        setOffline(playerId, true);
        return false;
      }
      setOffline(playerId, false);

      // L'entrée a pu évoluer pendant l'envoi.
      const latest = read(playerId, storyId);
      if (!latest || latest.inflight?.writeId !== sent.writeId) return true;
      const unchanged = stableStringify(latest.record.progress) === stableStringify(sent.progress);
      const revision = latest.record.revision;

      if (result.ok) {
        if (unchanged) write(clean(result.record, revision));
        else {
          const progress = { ...latest.record.progress, endingsReached: mergeEndings(latest.record.progress.endingsReached, result.record.progress.endingsReached) };
          write({ record: { ...latest.record, progress }, baseRevision: result.record.revision, dirty: true, inflight: null, conflict: null });
        }
      } else {
        const server = result.current;
        if (server && samePlaythrough(server.progress, latest.record.progress) && hasAllEndings(server.progress, latest.record.progress)) {
          write(clean(server, revision));
        } else {
          write({ ...latest, inflight: null, conflict: { remote: server } });
        }
      }
      notify();
    }
  }

  function flush(playerId: Id): Promise<void> {
    const running = flushing.get(playerId);
    if (running) return running;
    const run = lock(`is:sync:${playerId}`, async () => {
      const tried = new Set<Id>();
      for (;;) {
        const next = all(playerId).find((e) => e.dirty && !e.conflict && !tried.has(e.record.storyId));
        if (!next) return;
        tried.add(next.record.storyId);
        if (!(await push(playerId, next.record.storyId))) return;
      }
    })
      .catch(() => undefined)
      .finally(() => flushing.delete(playerId));
    flushing.set(playerId, run);
    return run;
  }

  function reconcile(playerId: Id, storyId: Id, server: SaveRecord | null) {
    const entry = read(playerId, storyId);
    if (entry?.dirty) {
      if (entry.conflict) write({ ...entry, conflict: { remote: server } });
      else if (!entry.inflight && (server?.revision ?? 0) !== entry.baseRevision) write({ ...entry, conflict: { remote: server } });
      return;
    }
    // Les révisions distantes ne reculent jamais : une lecture plus ancienne est ignorée.
    if (server && entry && server.revision < entry.baseRevision) return;
    if (server) write(adopt(entry, server));
    else if (entry) storage.remove(entryKey(playerId, storyId));
  }

  const cached = (playerId: Id) =>
    all(playerId).map((e) => e.record).sort((a, b) => b.progress.updatedAt.localeCompare(a.progress.updatedAt));

  function stage(playerId: Id, progress: StoryProgress, expectedRevision: number | undefined, backup?: BackupReason): SaveResult | null {
    const entry = read(playerId, progress.storyId);
    const revision = entry?.record.revision ?? 0;
    if (entry?.conflict || (expectedRevision !== undefined && expectedRevision !== revision)) {
      return { ok: false, reason: "conflict", current: entry?.record ?? null };
    }
    const record: SaveRecord = { formatVersion: SAVE_FORMAT_VERSION, playerId, storyId: progress.storyId, revision: revision + 1, savedAt: clock(), progress };
    const next: Entry = { record, baseRevision: entry?.baseRevision ?? 0, dirty: true, backup: backup ?? entry?.backup, inflight: entry?.inflight ?? null, conflict: null };
    return write(next) ? { ok: true, record, pending: true } : null;
  }

  return {
    scope: "account",

    async list(playerId) {
      await flush(playerId);
      let server: SaveRecord[];
      try {
        server = await remote.list(playerId);
      } catch (error) {
        setOffline(playerId, true);
        // Sans copie connue, prétendre qu'il n'y a aucune sauvegarde serait trompeur.
        if (!storage.get(syncedKey(playerId))) throw error;
        return cached(playerId);
      }
      setOffline(playerId, false);
      const ids = new Set([...server.map((r) => r.storyId), ...all(playerId).map((e) => e.record.storyId)]);
      for (const id of ids) reconcile(playerId, id, server.find((r) => r.storyId === id) ?? null);
      storage.set(syncedKey(playerId), clock());
      notify();
      return cached(playerId);
    },

    async load(playerId, storyId) {
      await flush(playerId);
      try {
        const server = await remote.load(playerId, storyId);
        setOffline(playerId, false);
        reconcile(playerId, storyId, server);
      } catch (error) {
        setOffline(playerId, true);
        if (!storage.get(syncedKey(playerId))) throw error;
      }
      return read(playerId, storyId)?.record ?? null;
    },

    async save(playerId, progress, expectedRevision, options) {
      const result = stage(playerId, progress, expectedRevision, options?.backup);
      // Stockage local indisponible : on ne peut pas garantir la conservation.
      if (!result) return { ok: false, reason: "unavailable" };
      if (result.ok) {
        notify();
        const running = flushing.get(playerId);
        void (running ? running.then(() => flush(playerId)) : flush(playerId));
      }
      return result;
    },

    async remove() {
      throw new Error("La suppression d'une sauvegarde de compte n'est pas autorisée.");
    },

    status(playerId) {
      const entries = all(playerId);
      return {
        offline: offline.get(playerId) ?? false,
        pending: entries.filter((e) => e.dirty && !e.conflict).map((e) => e.record.storyId),
        conflicts: entries.flatMap((e) => (e.conflict ? [{ storyId: e.record.storyId, local: e.record, remote: e.conflict.remote }] : [])),
      };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    flush,

    async resolveConflict(playerId, storyId, keep) {
      const entry = read(playerId, storyId);
      if (!entry?.conflict) return { ok: false, reason: "unavailable" };
      const { remote: server } = entry.conflict;
      const chosen = keep === "local" || !server ? entry.record.progress : server.progress;
      const other = keep === "local" || !server ? (server?.progress ?? null) : entry.record.progress;
      const progress = keepWithEndings(chosen, other);
      const revision = entry.record.revision + 1;

      if (keep === "remote" && server && hasAllEndings(server.progress, progress)) {
        const next = clean(server, revision);
        if (!write(next)) return { ok: false, reason: "unavailable" };
        notify();
        return { ok: true, record: next.record };
      }
      const record: SaveRecord = { ...entry.record, revision, savedAt: clock(), progress };
      const backup: BackupReason | undefined = keep === "local" && server ? "conflict" : undefined;
      if (!write({ record, baseRevision: server?.revision ?? 0, dirty: true, backup, inflight: null, conflict: null })) {
        return { ok: false, reason: "unavailable" };
      }
      notify();
      await flush(playerId);
      const after = read(playerId, storyId) ?? entry;
      if (after.conflict) return { ok: false, reason: "conflict", current: after.record };
      return after.dirty ? { ok: true, record: after.record, pending: true } : { ok: true, record: after.record };
    },

    async replace(playerId, progress, expectedRevision, backup) {
      await flush(playerId);
      const entry = read(playerId, progress.storyId);
      if (entry?.conflict) return { ok: false, reason: "conflict", current: entry.conflict.remote };
      if (entry?.dirty) return { ok: false, reason: "unavailable" };
      const result = await remote.save(playerId, progress, expectedRevision, { writeId: newWriteId(), backup: expectedRevision > 0 ? backup : undefined });
      if (result.ok) {
        setOffline(playerId, false);
        const next = clean(result.record, (read(playerId, progress.storyId)?.record.revision ?? 0) + 1);
        write(next);
        notify();
        return result;
      }
      if (result.reason === "conflict") {
        reconcile(playerId, progress.storyId, result.current);
        notify();
      } else setOffline(playerId, true);
      return result;
    },

    clearSynced(playerId) {
      for (const e of all(playerId)) if (!e.dirty) storage.remove(entryKey(playerId, e.record.storyId));
      if (all(playerId).length === 0) storage.remove(syncedKey(playerId));
      offline.delete(playerId);
      notify();
    },
  };
}
