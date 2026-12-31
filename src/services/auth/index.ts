import { routes } from "@/config/site";
import { getAccountProgress } from "@/data/progress";
import { createSupabaseProfileRepository, type ProfileRepository } from "@/data/supabase/profile-repository";
import { deviceStorage } from "@/services/platform";
import { AUTH_STORAGE_KEY, getSupabaseClient } from "@/services/supabase/client";
import { createAccountService, type AccountService } from "./account";

let service: AccountService | null = null;
let profiles: ProfileRepository | null = null;

const withTimeout = (task: Promise<unknown>, ms: number) =>
  Promise.race([task, new Promise((resolve) => setTimeout(resolve, ms))]).then(() => undefined);

/** Service de compte du navigateur, ou `null` si Supabase n'est pas configuré. */
export function getAccountService(): AccountService | null {
  if (service) return service;
  const client = getSupabaseClient();
  const progress = getAccountProgress();
  if (!client || !progress) return null;
  service = createAccountService({
    client,
    storage: deviceStorage,
    storageKey: AUTH_STORAGE_KEY,
    origin: window.location.origin,
    paths: { callback: routes.authCallback, newPassword: routes.newPassword },
    preserveGuest: async (id) => {
      const records = await progress.synced.list(id);
      const conflicts = progress.synced.status(id).conflicts;
      return conflicts.length === 0 && progress.migration.stashGuest(id, records);
    },
    discardPreservedGuest: (id) => progress.migration.dropStash(id),
    beforeSignOut: (account) => withTimeout(progress.synced.flush(account.id), 3000),
    afterSignOut: (account) => progress.synced.clearSynced(account.id),
  });
  return service;
}

export function getProfileRepository(): ProfileRepository | null {
  const client = getSupabaseClient();
  if (client) profiles ??= createSupabaseProfileRepository(client);
  return profiles;
}
