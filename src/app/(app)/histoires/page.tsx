import type { Metadata } from "next";
import { LiveCatalog } from "@/components/stories/live-catalog";
import { isDemoContent, repositories } from "@/data";

export const metadata: Metadata = { title: "Histoires" };

export default async function StoriesPage() {
  const [stories, categories] = await Promise.all([repositories.stories.listStories(), repositories.stories.listCategories()]);
  return (
    <div className="container-page">
      <LiveCatalog stories={stories} categories={categories} demo={isDemoContent} />
    </div>
  );
}
