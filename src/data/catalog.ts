import type { SupabaseClient } from "@supabase/supabase-js";
import type { Id } from "@/domain/common";
import type { Category, Story, StorySummary } from "@/domain/story";
import type { StoryNarrative } from "@/engine/narrative/types";

/** Catalogue public : histoires embarquées complétées par celles publiées depuis le Studio. */
export interface Catalog {
  stories: StorySummary[];
  categories: Category[];
}

export interface RemoteCatalog extends Catalog {
  overrides: Id[];
}

export interface RemoteStory {
  story: Story | null;
  narrative: StoryNarrative | null;
  overridden: boolean;
  categories: Category[];
}

export interface StoryBundle {
  story: Story;
  narrative: StoryNarrative | null;
  categories: Category[];
}

export function mergeCatalog(local: Catalog, remote: RemoteCatalog | null): Catalog {
  if (!remote) return local;
  const hidden = new Set([...remote.overrides, ...remote.stories.map((s) => s.id)]);
  const slugs = new Set(remote.stories.map((s) => s.slug));
  const kept = local.stories.filter((s) => !hidden.has(s.id) && !slugs.has(s.slug));
  // Une catégorie retirée en base reste affichée tant qu'une histoire embarquée l'utilise.
  const used = new Set(kept.flatMap((s) => s.categoryIds));
  const extra = local.categories.filter((c) => used.has(c.id) && !remote.categories.some((r) => r.id === c.id));
  return { stories: [...remote.stories, ...kept], categories: [...remote.categories, ...extra] };
}

export function resolveStory(local: StoryBundle | null, remote: RemoteStory | null): StoryBundle | null {
  if (!remote) return local;
  if (remote.story) return { story: remote.story, narrative: remote.narrative, categories: remote.categories };
  return remote.overridden ? null : local;
}

export function isDemoStory(story: StorySummary, fallback: boolean): boolean {
  return story.isDemo ?? fallback;
}

/** Vrai si la fonction n'existe pas encore en base (migrations du Studio non appliquées). */
export function isMissingFunction(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  return code === "PGRST202" || code === "42883";
}

export function createCatalogSource(client: SupabaseClient) {
  return {
    async catalog(): Promise<RemoteCatalog> {
      const { data, error } = await client.rpc("get_catalog");
      if (error || !data) throw Object.assign(new Error(error?.message ?? "empty"), { code: error?.code });
      return data as RemoteCatalog;
    },
    async story(slug: string): Promise<RemoteStory> {
      const { data, error } = await client.rpc("get_published_story", { p_slug: slug });
      if (error || !data) throw Object.assign(new Error(error?.message ?? "empty"), { code: error?.code });
      return data as RemoteStory;
    },
  };
}
