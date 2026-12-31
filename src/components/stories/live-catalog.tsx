"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { ProfileAccount } from "@/components/account/profile-account";
import { FeaturedCarousel } from "@/components/home/featured-carousel";
import { StartedStories } from "@/components/progress/player-progress";
import { SaveSyncPanel } from "@/components/progress/save-sync";
import { ReaderSession } from "@/components/reader/reader-session";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Reveal } from "@/components/ui/motion";
import { PageHeader, Section } from "@/components/ui/section";
import { routes } from "@/config/site";
import { isDemoStory, type Catalog as CatalogData, type StoryBundle } from "@/data/catalog";
import type { WardrobeCatalog } from "@/data/repositories";
import { byMostRecent } from "@/data/story-queries";
import type { Category, StorySummary } from "@/domain/story";
import { buildCast } from "@/engine/wardrobe/cast";
import { useLiveWardrobe } from "@/components/wardrobe/use-live-wardrobe";
import type { Story } from "@/domain/story";
import type { StoryNarrative } from "@/engine/narrative/types";
import { Catalog } from "./catalog";
import { categoryNames, StoryRail, StoryRow } from "./story-card";
import { StoryView } from "./story-view";
import { useCatalog, useLiveStory, type LiveStory } from "./use-catalog";

type CatalogProps = CatalogData & { demo: boolean };
const NO_CATEGORIES: Category[] = [];
const onlyDemo = (stories: StorySummary[], demo: boolean) => stories.length > 0 && stories.every((s) => isDemoStory(s, demo));
const titlesOf = (stories: StorySummary[]) => Object.fromEntries(stories.map((s) => [s.id, s.title]));

export function HomeCatalog({ demo, ...local }: CatalogProps) {
  const { stories, categories } = useCatalog(local.stories, local.categories);
  const featured = stories.filter((s) => s.isFeatured).map((s) => ({ ...s, genres: categoryNames(s, categories) }));
  const latest = [...stories].sort(byMostRecent).slice(0, 4);
  const recommended = stories.filter((s) => s.isRecommended).slice(0, 4);
  return (
    <>
      {featured.length > 0 && (
        <Section title="À la une" className="mt-4 md:mt-6">
          <Reveal>
            <FeaturedCarousel stories={featured} />
          </Reveal>
        </Section>
      )}
      <Section title="Nouveautés" action={{ href: routes.stories, label: "Tout voir" }}>
        <Reveal>
          <StoryRail stories={latest} categories={categories} />
        </Reveal>
      </Section>
      {recommended.length > 0 && (
        <Section title="Recommandations" description={onlyDemo(recommended, demo) ? "Une sélection éditoriale de démonstration." : undefined}>
          <ul className="grid gap-4 md:grid-cols-2">
            {recommended.map((story, i) => (
              <li key={story.id}>
                <Reveal delay={i * 0.06}>
                  <StoryRow story={story} categories={categories} />
                </Reveal>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}

export function LiveCatalog({ demo, ...local }: CatalogProps) {
  const { stories, categories } = useCatalog(local.stories, local.categories);
  return (
    <>
      <PageHeader
        eyebrow="Catalogue"
        title="Toutes les histoires"
        description={onlyDemo(stories, demo) ? "Romances, enquêtes et légendes à travers le Congo. Ces histoires sont des exemples de démonstration." : "Romances, enquêtes et légendes à travers le Congo."}
      />
      <Catalog stories={stories} categories={categories} />
    </>
  );
}

export function LiveSyncPanel({ stories }: { stories: StorySummary[] }) {
  return <SaveSyncPanel className="mt-6" titles={titlesOf(useCatalog(stories, NO_CATEGORIES).stories)} />;
}

export function LiveStartedStories({ stories }: { stories: StorySummary[] }) {
  return <StartedStories stories={useCatalog(stories, NO_CATEGORIES).stories} />;
}

export function LiveProfileAccount({ stories }: { stories: StorySummary[] }) {
  return <ProfileAccount titles={titlesOf(useCatalog(stories, NO_CATEGORIES).stories)} />;
}

function Pending({ state, retry }: { state: Exclude<LiveStory, { status: "ready" }>; retry: () => void }) {
  if (state.status === "loading") return <p aria-busy="true" className="py-24 text-center text-sm text-cream-300">Ouverture de l&apos;histoire…</p>;
  if (state.status === "failed") {
    return <EmptyState icon="refresh" title="Histoire indisponible" description="Impossible de joindre le serveur. Vérifiez votre connexion puis réessayez." action={<Button onClick={retry}>Réessayer</Button>} />;
  }
  return <EmptyState icon="stories" title="Histoire introuvable" description="Cette histoire n'existe pas ou n'est plus disponible." action={<ButtonLink href={routes.stories}>Voir le catalogue</ButtonLink>} />;
}

interface LiveProps {
  slug: string;
  local: StoryBundle | null;
  catalog: WardrobeCatalog;
  demo: boolean;
}

function useTitle(state: LiveStory, prefix = "") {
  const title = state.status === "ready" ? state.bundle.story.title : null;
  useEffect(() => {
    if (title) document.title = `${prefix}${title} · Interactive Stories`;
  }, [title, prefix]);
}

export function LiveStoryView({ slug, local, catalog, demo }: LiveProps) {
  const { state, retry } = useLiveStory(slug, local, false);
  useTitle(state);
  const live = useLiveWardrobe(catalog);
  if (state.status !== "ready") return <div className="container-page pt-16"><Pending state={state} retry={retry} /></div>;
  return <StoryView {...state.bundle} catalog={live} isDemo={isDemoStory(state.bundle.story, demo)} />;
}

function ReaderFrame({ children }: { children: ReactNode }) {
  return <main className="grid min-h-dvh place-items-center p-5">{children}</main>;
}

/** Attend la version publiée avant d'ouvrir la partie, pour ne pas juger une sauvegarde incompatible. */
export function LiveReader({ slug, local, catalog, demo }: LiveProps) {
  const { state, retry } = useLiveStory(slug, local, true);
  useTitle(state, "Lecture · ");
  if (state.status !== "ready") return <ReaderFrame><Pending state={state} retry={retry} /></ReaderFrame>;
  const { story, narrative } = state.bundle;
  const exitHref = routes.story(story.slug);
  if (!narrative || narrative.chapters.length === 0) {
    return (
      <ReaderFrame>
        <EmptyState icon="lock" title="Chapitre indisponible" description={`« ${story.title} » n'a pas encore de chapitre jouable.`} action={<ButtonLink href={exitHref}>Retour à l&apos;histoire</ButtonLink>} />
      </ReaderFrame>
    );
  }
  return <LiveReaderBody story={story} narrative={narrative} catalog={catalog} demo={demo} exitHref={exitHref} />;
}

function LiveReaderBody({ story, narrative, catalog, demo, exitHref }: { story: Story; narrative: StoryNarrative; catalog: WardrobeCatalog; demo: boolean; exitHref: string }) {
  const live = useLiveWardrobe(catalog);
  return (
    <ReaderSession
      key={story.id}
      narrative={narrative}
      chapters={story.chapters}
      cast={buildCast(story.characters, live)}
      catalog={live}
      storyTitle={story.title}
      fallbackBackground={story.backdropAsset}
      exitHref={exitHref}
      isPreview={isDemoStory(story, demo)}
    />
  );
}

/** Entrée des histoires créées dans le Studio : `/histoire?slug=` et `/lecture?slug=`. */
export function QueryStory({ view, catalog }: { view: "details" | "reader"; catalog: WardrobeCatalog }) {
  const slug = useSearchParams().get("slug") ?? "";
  const View = view === "reader" ? LiveReader : LiveStoryView;
  return <View key={slug} slug={slug} local={null} catalog={catalog} demo={false} />;
}
