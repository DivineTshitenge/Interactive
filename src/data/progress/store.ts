import type { Id } from "@/domain/common";
import type { StoryProgress } from "@/engine/progression";
import type { SyncStatus } from "./sync-repository";
import type { ProgressRepository, SaveRecord, SaveResult } from "./types";

export interface ProgressSnapshot {
  loaded: boolean;
  records: SaveRecord[];
  /** Vrai si les sauvegardes n'ont pas pu être chargées. */
  failed?: boolean;
  sync?: SyncStatus;
}

export const EMPTY_SNAPSHOT: ProgressSnapshot = { loaded: false, records: [] };

interface SyncAware {
  status?: (playerId: Id) => SyncStatus;
  subscribe?: (listener: () => void) => () => void;
}

/** Cache observable des sauvegardes d'un joueur. Les écritures sont exécutées dans l'ordre. */
export function createProgressStore(repository: ProgressRepository & SyncAware, playerId: Id) {
  let snapshot = EMPTY_SNAPSHOT;
  let queue: Promise<unknown> = Promise.resolve();
  let refreshing: Promise<void> | null = null;
  const listeners = new Set<() => void>();

  const emit = (next: ProgressSnapshot) => {
    snapshot = repository.status ? { ...next, sync: repository.status(playerId) } : next;
    listeners.forEach((l) => l());
  };
  const publish = (records: SaveRecord[], failed = false) =>
    emit({ loaded: true, failed, records: [...records].sort((a, b) => b.progress.updatedAt.localeCompare(a.progress.updatedAt)) });
  const unsubscribe = repository.subscribe?.(() => {
    if (snapshot.loaded) emit(snapshot);
  });
  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
  };
  const find = (storyId: Id) => snapshot.records.find((r) => r.storyId === storyId) ?? null;
  const replace = (storyId: Id, record: SaveRecord | null) =>
    publish([...snapshot.records.filter((r) => r.storyId !== storyId), ...(record ? [record] : [])], snapshot.failed);

  return {
    scope: repository.scope,
    playerId,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getSnapshot: () => snapshot,
    find,
    refresh: () =>
      enqueue(async () => {
        try {
          publish(await repository.list(playerId));
        } catch {
          publish(snapshot.records, true);
        }
      }),
    /** Partage un chargement déjà demandé, pour l'affichage simultané de plusieurs composants. */
    refreshShared(): Promise<void> {
      refreshing ??= this.refresh().finally(() => {
        refreshing = null;
      });
      return refreshing;
    },
    /** `expectedRevision` fige la version sur laquelle l'appelant s'appuie. */
    save: (progress: StoryProgress, expectedRevision?: number): Promise<SaveResult> =>
      enqueue(async () => {
        const result = await repository
          .save(playerId, progress, expectedRevision ?? find(progress.storyId)?.revision ?? 0)
          .catch((): SaveResult => ({ ok: false, reason: "unavailable" }));
        if (result.ok) replace(progress.storyId, result.record);
        else if (result.reason === "conflict") replace(progress.storyId, result.current);
        return result;
      }),
    remove: (storyId: Id) =>
      enqueue(async () => {
        await repository.remove(playerId, storyId);
        replace(storyId, null);
      }),
    /** Attend la fin des écritures en file. */
    idle: () => enqueue(async () => undefined),
    dispose: () => unsubscribe?.(),
  };
}

export type ProgressStore = ReturnType<typeof createProgressStore>;
