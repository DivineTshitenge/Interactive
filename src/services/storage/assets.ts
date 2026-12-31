import type { AssetKey } from "@/domain/common";
import { getSupabaseConfig } from "@/services/supabase/config";

export interface AssetResolver {
  getUrl(key: AssetKey): string;
}

/** Bucket public de Supabase Storage créé par les migrations SQL. */
export const STORY_ASSETS_BUCKET = "story-assets";

export function createResolver(baseUrl: string): AssetResolver {
  const base = baseUrl.replace(/\/+$/, "");
  return {
    getUrl: (key) => `${base}/${key.replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/")}`,
  };
}

export function createSupabaseResolver(projectUrl: string): AssetResolver {
  return createResolver(`${projectUrl.replace(/\/+$/, "")}/storage/v1/object/public/${STORY_ASSETS_BUCKET}`);
}

/** Copie embarquée dans `public/assets`, utilisée sans Supabase ou si un fichier distant est indisponible. */
export const localAssetResolver = createResolver("/assets");

const config = getSupabaseConfig();

export const assetResolver: AssetResolver = config ? createSupabaseResolver(config.url) : localAssetResolver;

export function assetUrl(key: AssetKey): string {
  return assetResolver.getUrl(key);
}

/** Organisation des clés dans le bucket. */
export const assetKeys = {
  storyCover: (storyId: string) => `stories/${storyId}/cover.webp`,
  storyBanner: (storyId: string) => `stories/${storyId}/banner.webp`,
  background: (storyId: string, name: string) => `stories/${storyId}/backgrounds/${name}.webp`,
  wardrobeLayer: (itemId: string, depth: string) => `wardrobe/${itemId}/${depth}.webp`,
};
