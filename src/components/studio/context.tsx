"use client";

import { createContext, useCallback, useContext } from "react";
import { localRepositories } from "@/data/local";
import type { WardrobeCatalog } from "@/data/repositories";
import type { StudioServices } from "@/data/supabase";
import type { MediaAsset } from "@/data/supabase/media-repository";
import type { StudioCategory } from "@/data/supabase/studio-repository";
import type { Story } from "@/domain/story";
import type { StoryNarrative } from "@/engine/narrative/types";
import { fromBundledStory, summarize, type StudioListing, type StudioStorySummary } from "@/studio/model";
import { useResource, type Resource } from "./ui";

export interface BundledStory {
  story: Story;
  narrative: StoryNarrative | null;
}

export async function loadBundled(): Promise<BundledStory[]> {
  const { stories } = localRepositories;
  const list = await stories.listStories();
  return Promise.all(list.map(async ({ id, slug }) => ({ story: (await stories.getStoryBySlug(slug))!, narrative: await stories.getNarrative(id) })));
}

export interface StudioContextValue extends StudioServices {
  wardrobe: WardrobeCatalog;
  bundled: BundledStory[];
  categories: Resource<StudioCategory[]>;
  mediaList: Resource<MediaAsset[]>;
}

export const StudioContext = createContext<StudioContextValue | null>(null);

export function useStudio() {
  const value = useContext(StudioContext);
  if (!value) throw new Error("StudioContext manquant");
  return value;
}

export type ListedStory = StudioStorySummary & { bundled: boolean };

/** Histoires du Studio suivies des histoires embarquées qui n'y ont pas encore été reprises. */
export function listAll(listing: StudioListing, bundled: BundledStory[]): ListedStory[] {
  const taken = new Set([...listing.overrides.map((o) => o.id), ...listing.stories.map((s) => s.id)]);
  return [
    ...listing.stories.map((s) => ({ ...s, bundled: false })),
    ...bundled.filter((b) => !taken.has(b.story.id)).map((b) => ({ ...summarize(fromBundledStory(b.story, b.narrative)), bundled: true })),
  ];
}

export function takenSlugs(listing: StudioListing, bundled: BundledStory[], exceptId?: string): string[] {
  return [...listing.stories, ...listing.overrides, ...bundled.map((b) => b.story)].filter((s) => s.id !== exceptId).map((s) => s.slug);
}

export function useListing() {
  const { studio, bundled } = useStudio();
  return useResource(useCallback(async () => {
    const listing = await studio.listStories();
    return { listing, stories: listAll(listing, bundled) };
  }, [studio, bundled]));
}

export function useImport() {
  const { studio, bundled } = useStudio();
  return async (id: string) => {
    const entry = bundled.find((b) => b.story.id === id);
    if (!entry) throw new Error("unknown");
    await studio.importStory(fromBundledStory(entry.story, entry.narrative), entry.story.publishedAt);
  };
}
