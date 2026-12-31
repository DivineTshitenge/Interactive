import type { StoryFilters, StorySummary } from "@/domain/story";

function normalize(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

export function byMostRecent(a: StorySummary, b: StorySummary): number {
  return b.publishedAt.localeCompare(a.publishedAt);
}

export function filterStories(stories: readonly StorySummary[], filters: StoryFilters): StorySummary[] {
  const query = normalize(filters.query ?? "");
  return stories
    .filter((story) => {
      if (filters.categoryId && !story.categoryIds.includes(filters.categoryId)) return false;
      if (filters.city && story.location.city !== filters.city) return false;
      if (filters.status && story.status !== filters.status) return false;
      if (!query) return true;
      const haystack = [story.title, story.tagline, story.location.city, story.location.district ?? ""].join(" ");
      return normalize(haystack).includes(query);
    })
    .sort(filters.sort === "title" ? (a, b) => a.title.localeCompare(b.title, "fr") : byMostRecent);
}

export function listCities(stories: readonly StorySummary[]): string[] {
  return [...new Set(stories.map((s) => s.location.city))].sort((a, b) => a.localeCompare(b, "fr"));
}
