import type { Id } from "@/domain/common";
import { deviceStorage, withDeviceLock, withMemoryFallback } from "@/services/platform";
import { getSupabaseClient } from "@/services/supabase/client";
import { createLocalProgressRepository } from "./local-repository";
import { createMigrationService, type MigrationService } from "./migration";
import { createSupabaseProgressRepository, type RemoteProgressRepository } from "./supabase-repository";
import { createSyncedProgressRepository, type SyncedProgressRepository } from "./sync-repository";
import { LOCAL_PLAYER_ID, type ProgressRepository } from "./types";

/** Sauvegardes sur l'appareil, pour les joueurs sans session. */
export const localProgressRepository: ProgressRepository = createLocalProgressRepository(deviceStorage);

export interface AccountProgress {
  remote: RemoteProgressRepository;
  synced: SyncedProgressRepository;
  migration: MigrationService;
}

let account: AccountProgress | null = null;

/** Sauvegardes liées au compte Supabase. `null` côté serveur ou sans configuration. */
export function getAccountProgress(): AccountProgress | null {
  if (account) return account;
  const client = getSupabaseClient();
  if (!client) return null;
  const remote = createSupabaseProgressRepository(client);
  const synced = createSyncedProgressRepository(remote, withMemoryFallback(deviceStorage), { lock: withDeviceLock });
  account = { remote, synced, migration: createMigrationService({ storage: deviceStorage, remote, synced }) };
  return account;
}

/** Point unique de sélection de la source des sauvegardes, côté client. */
export function getProgressRepository(playerId: Id): ProgressRepository {
  if (playerId === LOCAL_PLAYER_ID) return localProgressRepository;
  const services = getAccountProgress();
  if (!services) throw new Error("Supabase n'est pas disponible.");
  return services.synced;
}

export type { ProgressRepository, SaveRecord, SaveResult } from "./types";
