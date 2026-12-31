import Link from "next/link";
import { AssetImage } from "@/components/ui/asset-image";
import { Badge } from "@/components/ui/badge";
import { Icon } from "@/components/ui/icon";
import { storyStatusLabels } from "@/config/labels";
import { routes } from "@/config/site";
import type { Category, StorySummary } from "@/domain/story";
import { formatLocation } from "@/lib/format";

export function categoryNames(story: StorySummary, categories: Category[]): string[] {
  return story.categoryIds.flatMap((id) => categories.find((c) => c.id === id)?.label ?? []);
}

export function StoryCard({ story, categories }: { story: StorySummary; categories: Category[] }) {
  return (
    <Link href={routes.story(story.slug)} className="group block rounded-2xl">
      <div
        className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-ink-800 ring-1 ring-white/10 transition duration-500 ease-cinema group-hover:-translate-y-1.5 group-hover:shadow-[0_20px_50px_-15px_var(--accent)]"
        style={{ "--accent": story.accentColor } as React.CSSProperties}
      >
        <AssetImage asset={story.coverAsset} sizes="(min-width: 1024px) 25vw, 50vw" className="transition duration-700 ease-cinema group-hover:scale-105" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/10 to-transparent" />
        {story.status === "upcoming" && (
          <Badge className="absolute top-3 left-3 bg-ink-950/70 backdrop-blur">{storyStatusLabels.upcoming}</Badge>
        )}
        <div className="absolute inset-x-0 bottom-0 p-3.5 md:p-4">
          <p className="mb-1 text-[11px] font-bold tracking-widest uppercase" style={{ color: story.accentColor }}>
            {categoryNames(story, categories)[0]}
          </p>
          <h3 className="font-display text-lg leading-tight font-medium text-balance md:text-xl">{story.title}</h3>
        </div>
      </div>
      <p className="mt-2.5 flex items-center gap-1.5 text-xs text-cream-400">
        <Icon name="pin" className="size-3.5 shrink-0" />
        <span className="truncate">{formatLocation(story.location)}</span>
      </p>
    </Link>
  );
}

export function StoryRow({ story, categories }: { story: StorySummary; categories: Category[] }) {
  return (
    <Link href={routes.story(story.slug)} className="group flex gap-4 rounded-2xl border border-white/5 bg-ink-900 p-3 transition hover:border-white/15 hover:bg-ink-800">
      <div className="relative aspect-[3/4] w-24 shrink-0 overflow-hidden rounded-xl md:w-28">
        <AssetImage asset={story.coverAsset} sizes="120px" className="transition duration-500 group-hover:scale-105" />
      </div>
      <div className="flex min-w-0 flex-col justify-center gap-1.5 py-1 pr-2">
        <p className="text-[11px] font-bold tracking-widest text-ember-300 uppercase">{categoryNames(story, categories).join(" · ")}</p>
        <h3 className="font-display text-lg leading-tight md:text-xl">{story.title}</h3>
        <p className="line-clamp-2 text-sm leading-relaxed text-cream-300">{story.tagline}</p>
        <p className="text-xs text-cream-400">
          {formatLocation(story.location)} · {storyStatusLabels[story.status]}
        </p>
      </div>
    </Link>
  );
}

export function StoryGrid({ stories, categories }: { stories: StorySummary[]; categories: Category[] }) {
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-4 lg:gap-x-6">
      {stories.map((story) => (
        <li key={story.id}>
          <StoryCard story={story} categories={categories} />
        </li>
      ))}
    </ul>
  );
}

/** Rangée défilante sur mobile, grille sur grand écran. */
export function StoryRail({ stories, categories }: { stories: StorySummary[]; categories: Category[] }) {
  return (
    <ul className="no-scrollbar -mx-5 flex snap-x snap-mandatory scroll-px-5 gap-4 overflow-x-auto px-5 pt-2 md:-mx-8 md:scroll-px-8 md:px-8 lg:mx-0 lg:grid lg:grid-cols-4 lg:gap-6 lg:overflow-visible lg:px-0">
      {stories.map((story) => (
        <li key={story.id} className="w-[44vw] max-w-56 shrink-0 snap-start lg:w-auto lg:max-w-none">
          <StoryCard story={story} categories={categories} />
        </li>
      ))}
    </ul>
  );
}
