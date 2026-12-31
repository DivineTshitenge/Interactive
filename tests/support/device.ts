import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { createLocalProgressRepository } from "@/data/progress/local-repository";
import { createMigrationService } from "@/data/progress/migration";
import { createSupabaseProgressRepository } from "@/data/progress/supabase-repository";
import { createSyncedProgressRepository } from "@/data/progress/sync-repository";
import { createSupabaseProfileRepository } from "@/data/supabase/profile-repository";
import type { StoryNarrative } from "@/engine/narrative/types";
import { advanceProgress, chooseInProgress, continueToNextChapter, type StoryProgress } from "@/engine/progression";
import { createAccountService } from "@/services/auth/account";
import { memoryStorage } from "../fixtures";

export const T0 = "2026-01-01T10:00:00.000Z";
export const T1 = "2026-01-02T10:00:00.000Z";

export function play(n: StoryNarrative, p: StoryProgress, ...choices: string[]) {
  const run = () => {
    while (advanceProgress(n, p, T0) !== p) p = advanceProgress(n, p, T0);
  };
  for (const choice of choices) {
    run();
    p = continueToNextChapter(n, p, T0);
    run();
    const next = chooseInProgress(n, p, choice, T0);
    assert.notEqual(next, p, `choix impossible : ${choice}`);
    p = next;
  }
  run();
  return p;
}

let counter = 0;

/** Un appareil indépendant, avec son propre stockage et sa propre session. */
export function createDevice(opts: { url: string; key: string; fetch?: typeof fetch; storage?: ReturnType<typeof memoryStorage>; storageKey?: string }) {
  const storage = opts.storage ?? memoryStorage();
  const storageKey = opts.storageKey ?? `test-auth-${++counter}`;
  const net = { offline: false };
  const client = createClient(opts.url, opts.key, {
    auth: {
      storageKey, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false,
      storage: { getItem: storage.get, setItem: storage.set, removeItem: storage.remove },
    },
    db: { retry: false },
    global: {
      fetch: (input, init) => {
        if (net.offline) return Promise.reject(new TypeError("Failed to fetch"));
        return (opts.fetch ?? fetch)(input, init);
      },
    },
  });
  const remote = createSupabaseProgressRepository(client);
  const synced = createSyncedProgressRepository(remote, storage);
  const migration = createMigrationService({ storage, remote, synced });
  const local = createLocalProgressRepository(storage);
  const account = createAccountService({
    client, storage, storageKey, origin: "https://app.test",
    paths: { callback: "/auth/confirmation", newPassword: "/nouveau-mot-de-passe" },
    preserveGuest: async (id) => migration.stashGuest(id, await synced.list(id)),
    discardPreservedGuest: migration.dropStash,
    beforeSignOut: (a) => synced.flush(a.id),
    afterSignOut: (a) => synced.clearSynced(a.id),
  });
  const id = () => account.getState().account!.id;
  return { storage, storageKey, net, client, remote, synced, migration, local, account, id, profiles: createSupabaseProfileRepository(client) };
}
