import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LiveStoryView } from "@/components/stories/live-catalog";
import { isDemoContent, repositories } from "@/data";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

export async function generateStaticParams() {
  const stories = await repositories.stories.listStories();
  return stories.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const story = await repositories.stories.getStoryBySlug((await params).slug);
  return story ? { title: story.title, description: story.tagline } : {};
}

export default async function StoryPage({ params }: Props) {
  const story = await repositories.stories.getStoryBySlug((await params).slug);
  if (!story) notFound();

  const [categories, catalog, narrative] = await Promise.all([
    repositories.stories.listCategories(),
    repositories.wardrobe.getCatalog(),
    repositories.stories.getNarrative(story.id),
  ]);
  return <LiveStoryView key={story.slug} slug={story.slug} local={{ story, narrative, categories }} catalog={catalog} demo={isDemoContent} />;
}
