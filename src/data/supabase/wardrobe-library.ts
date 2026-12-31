import type { SupabaseClient } from "@supabase/supabase-js";
import type { Id } from "@/domain/common";
import type { CharacterLook, GraphicLayer, OutfitSlot, WardrobeCategory, WardrobeGroup, WardrobeItem } from "@/engine/wardrobe/types";
import { randomId, slugify } from "@/studio/model";
import { StudioError, unwrap } from "./studio-repository";

interface Row {
  id: string;
  name: string;
  category: WardrobeCategory;
  slot: OutfitSlot;
  layers: GraphicLayer[];
  compatible_bodies: string[];
  archived: boolean;
}

const COLUMNS = "id,name,category,slot,layers,compatible_bodies,archived";
const LOOK_COLUMNS = "id,name,asset,archived";

interface LookRow {
  id: string;
  name: string;
  asset: string;
  archived: boolean;
}

const toLook = (r: LookRow): CharacterLook => ({ id: r.id, name: r.name, asset: r.asset, archived: r.archived });

const toItem = (r: Row): WardrobeItem => ({
  id: r.id,
  name: r.name,
  category: r.category,
  slot: r.slot,
  layers: r.layers,
  compatibleBodies: r.compatible_bodies,
  price: null,
  archived: r.archived,
});

export interface WardrobeDraft {
  name: string;
  category: WardrobeCategory;
  slot: OutfitSlot;
  group?: WardrobeGroup;
  layers: GraphicLayer[];
  compatibleBodies: Id[];
}

/** Articles importés dans le Studio. Les articles embarqués restent dans le catalogue local. */
export function createWardrobeLibrary(client: SupabaseClient) {
  const table = () => client.from("wardrobe_items");
  return {
    async list(): Promise<WardrobeItem[]> {
      return ((unwrap(await table().select(COLUMNS).order("name")) as Row[]) ?? []).map(toItem);
    },

    async save(draft: WardrobeDraft, id?: Id): Promise<WardrobeItem> {
      const name = draft.name.trim();
      if (!name) throw new StudioError("invalid", "Le nom de l'article est obligatoire.");
      if (!draft.layers.length) throw new StudioError("invalid", "Ajoutez au moins une image pour cet article.");
      if (!draft.compatibleBodies.length) throw new StudioError("invalid", "Choisissez au moins une silhouette compatible.");
      const row = {
        id: id ?? `${slugify(name, 40) || "article"}-${randomId(6)}`,
        name,
        category: draft.category,
        slot: draft.slot,
        layers: draft.layers,
        compatible_bodies: draft.compatibleBodies,
        archived: false,
      };
      const saved = id
        ? await table().update({ name: row.name, category: row.category, slot: row.slot, layers: row.layers, compatible_bodies: row.compatible_bodies }).eq("id", id).select(COLUMNS).single()
        : await table().insert(row).select(COLUMNS).single();
      return toItem(unwrap(saved) as Row);
    },

    /** Retire l'article des propositions sans supprimer le fichier ni les tenues déjà portées. */
    async setArchived(id: Id, archived: boolean): Promise<void> {
      unwrap(await table().update({ archived }).eq("id", id).select("id"));
    },

    async listLooks(): Promise<CharacterLook[]> {
      return ((unwrap(await client.from("wardrobe_looks").select(LOOK_COLUMNS).order("name")) as LookRow[]) ?? []).map(toLook);
    },

    async saveLook(name: string, asset: string): Promise<CharacterLook> {
      const trimmed = name.trim();
      if (!trimmed) throw new StudioError("invalid", "Le nom du look est obligatoire.");
      if (!asset) throw new StudioError("invalid", "Ajoutez l'illustration du look.");
      const row = { id: `${slugify(trimmed, 40) || "look"}-${randomId(6)}`, name: trimmed, asset, archived: false };
      return toLook(unwrap(await client.from("wardrobe_looks").insert(row).select(LOOK_COLUMNS).single()) as LookRow);
    },

    async setLookArchived(id: Id, archived: boolean): Promise<void> {
      unwrap(await client.from("wardrobe_looks").update({ archived }).eq("id", id).select("id"));
    },

    async getBaseAsset(): Promise<string> {
      const row = unwrap(await client.from("wardrobe_settings").select("base_asset").eq("id", "base").maybeSingle()) as { base_asset: string } | null;
      return row?.base_asset ?? "";
    },

    async setBaseAsset(baseAsset: string): Promise<void> {
      const updated = await client.from("wardrobe_settings").update({ base_asset: baseAsset }).eq("id", "base").select("id");
      if (!updated.error && updated.data?.length) return;
      unwrap(await client.from("wardrobe_settings").insert({ id: "base", base_asset: baseAsset }).select("id"));
    },
  };
}

export type WardrobeLibrary = ReturnType<typeof createWardrobeLibrary>;

/** Catalogue public : articles encore proposés et articles archivés déjà utilisés. */
export async function listPublicWardrobe(client: SupabaseClient): Promise<WardrobeItem[]> {
  const { data, error } = await client.from("wardrobe_items").select(COLUMNS);
  if (error || !data) return [];
  return (data as Row[]).map(toItem);
}

export async function listPublicLooks(client: SupabaseClient): Promise<{ looks: CharacterLook[]; baseAsset: string }> {
  const [looks, settings] = await Promise.all([
    client.from("wardrobe_looks").select(LOOK_COLUMNS),
    client.from("wardrobe_settings").select("base_asset").eq("id", "base").maybeSingle(),
  ]);
  return {
    looks: looks.error || !looks.data ? [] : (looks.data as LookRow[]).map(toLook),
    baseAsset: settings.error || !settings.data ? "" : (settings.data as { base_asset: string }).base_asset,
  };
}
