import type { Id, IsoDate } from "@/domain/common";
import type { StoryProgress } from "@/engine/progression";

export const SAVE_FORMAT_VERSION = 1;

/** Identifiant des sauvegardes faites sur l'appareil sans compte. */
export const LOCAL_PLAYER_ID: Id = "guest";

/** Enveloppe d'une sauvegarde, commune au stockage local et à Supabase. */
export interface SaveRecord {
  formatVersion: typeof SAVE_FORMAT_VERSION;
  playerId: Id;
  storyId: Id;
  /** Incrémentée à chaque écriture pour détecter les conflits entre appareils. */
  revision: number;
  savedAt: IsoDate;
  progress: StoryProgress;
}

export type SaveResult =
  /** `pending` : conservée sur l'appareil, en attente d'envoi vers le compte. */
  | { ok: true; record: SaveRecord; pending?: boolean }
  | { ok: false; reason: "conflict"; current: SaveRecord | null }
  | { ok: false; reason: "unavailable" };

export interface SaveOptions {
  /** Identifiant unique de l'écriture : la rejouer ne crée pas de doublon. */
  writeId?: string;
  /** Archive côté serveur la version remplacée. */
  backup?: "migration" | "conflict" | "restore";
}

/**
 * Contrat de sauvegarde de la progression. Interface asynchrone pour que
 * le stockage local puisse être remplacé par Supabase sans toucher à l'interface.
 */
export interface ProgressRepository {
  /** `device` : sur cet appareil uniquement. `account` : lié au compte du joueur. */
  readonly scope: "device" | "account";
  list(playerId: Id): Promise<SaveRecord[]>;
  load(playerId: Id, storyId: Id): Promise<SaveRecord | null>;
  /**
   * `expectedRevision` : révision lue avant modification (0 pour une création).
   * Si la sauvegarde a changé entre-temps, l'écriture est refusée.
   */
  save(playerId: Id, progress: StoryProgress, expectedRevision?: number, options?: SaveOptions): Promise<SaveResult>;
  remove(playerId: Id, storyId: Id): Promise<void>;
}
