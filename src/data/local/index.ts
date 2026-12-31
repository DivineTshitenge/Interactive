import type { Category, Story, StorySummary } from "@/domain/story";
import type { StoryNarrative } from "@/engine/narrative/types";
import type { CharacterAppearance } from "@/engine/wardrobe/types";
import { BUNDLED_LOOKS, DEFAULT_BASE_ASSET } from "@/engine/wardrobe/looks";
import type { Repositories, WardrobeCatalog } from "@/data/repositories";
import categoriesJson from "./seed/categories.json";
import storiesJson from "./seed/stories.json";
import { narrativeFiles } from "./seed/narratives";
import wardrobeJson from "./seed/wardrobe.json";

// Les fichiers JSON imitent le contenu des futures tables.
const categories = categoriesJson as Category[];
const stories = storiesJson as Story[];
const narratives = new Map((narrativeFiles as StoryNarrative[]).map((n) => [n.storyId, n]));
const wardrobe = wardrobeJson as unknown as WardrobeCatalog & { defaultAppearance: CharacterAppearance };

function toSummary(story: Story): StorySummary {
  const { id, slug, title, tagline, categoryIds, location, status, coverAsset, bannerAsset } = story;
  const { accentColor, chapterCount, publishedAt, isFeatured, isRecommended } = story;
  return {
    id, slug, title, tagline, categoryIds, location, status, coverAsset, bannerAsset,
    accentColor, chapterCount, publishedAt, isFeatured, isRecommended,
  };
}

export const localRepositories: Repositories = {
  source: "demo",
  stories: {
    listCategories: async () => categories,
    listStories: async () => stories.map(toSummary),
    getStoryBySlug: async (slug) => stories.find((s) => s.slug === slug) ?? null,
    getNarrative: async (storyId) => narratives.get(storyId) ?? null,
    getChapterScript: async (chapterId) =>
      [...narratives.values()].flatMap((n) => n.chapters).find((s) => s.chapterId === chapterId) ?? null,
  },
  wardrobe: {
    getCatalog: async () => ({ bodies: wardrobe.bodies, items: wardrobe.items, looks: BUNDLED_LOOKS, baseAsset: DEFAULT_BASE_ASSET }),
    getDefaultAppearance: async () => wardrobe.defaultAppearance,
  },
  // Liste d'histoires et portefeuille : pas encore disponibles.
  player: {
    listSavedStories: async () => [],
    getWallet: async () => null,
  },
};
