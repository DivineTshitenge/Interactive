import type { SupabaseClient } from "@supabase/supabase-js";
import type { Id, IsoDate } from "@/domain/common";

export interface StoredProfile {
  id: Id;
  displayName: string;
  createdAt: IsoDate;
}

export interface ProfileRepository {
  get(playerId: Id): Promise<StoredProfile | null>;
  rename(playerId: Id, displayName: string): Promise<StoredProfile>;
}

export const DISPLAY_NAME_MIN = 2;
export const DISPLAY_NAME_MAX = 40;

export function normalizeDisplayName(value: string): string | null {
  const name = value.replace(/\s+/g, " ").trim();
  const length = [...name].length;
  return length >= DISPLAY_NAME_MIN && length <= DISPLAY_NAME_MAX ? name : null;
}

const COLUMNS = "id, display_name, created_at";
const toProfile = (row: { id: string; display_name: string; created_at: string }): StoredProfile => ({
  id: row.id, displayName: row.display_name, createdAt: row.created_at,
});

/** Le profil est créé par un déclencheur SQL ; le client ne peut modifier que le nom. */
export function createSupabaseProfileRepository(client: SupabaseClient): ProfileRepository {
  return {
    async get(playerId) {
      const { data, error } = await client.from("profiles").select(COLUMNS).eq("id", playerId).maybeSingle();
      if (error) throw new Error(error.message);
      return data ? toProfile(data) : null;
    },
    async rename(playerId, displayName) {
      const name = normalizeDisplayName(displayName);
      if (!name) throw new Error("invalid_name");
      const { data, error } = await client.from("profiles").update({ display_name: name }).eq("id", playerId).select(COLUMNS).single();
      if (error) throw new Error(error.message);
      return toProfile(data);
    },
  };
}
