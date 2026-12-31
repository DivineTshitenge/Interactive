import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LiveReader } from "@/components/stories/live-catalog";
import { isDemoContent, repositories } from "@/data";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

export async function generateStaticParams() {
  const stories = await repositories.stories.listStories();
  return stories.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const story = await repositories.stories.getStoryBySlug((await params).slug);
  return story ? { title: `Lecture · ${story.title}` } : {};
}

export default async function ReaderPage({ params }: Props) {
  const story = await repositories.stories.getStoryBySlug((await params).slug);
  if (!story) notFound();

  const [narrative, catalog] = await Promise.all([repositories.stories.getNarrative(story.id), repositories.wardrobe.getCatalog()]);
  return <LiveReader key={story.slug} slug={story.slug} local={{ story, narrative, categories: [] }} catalog={catalog} demo={isDemoContent} />;
}
