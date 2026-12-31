import Link from "next/link";
import { categoryNames } from "@/components/stories/story-card";
import { PlayerChapterList, PlayerEndings, StartButton } from "@/components/progress/story-progress";
import { CharacterCard } from "@/components/stories/story-details";
import { AssetImage } from "@/components/ui/asset-image";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Section } from "@/components/ui/section";
import { storyStatusLabels } from "@/config/labels";
import { routes } from "@/config/site";
import type { StoryBundle } from "@/data/catalog";
import type { WardrobeCatalog } from "@/data/repositories";
import { formatDuration, formatLocation, pluralize } from "@/lib/format";

/** Page de présentation d'une histoire. */
export function StoryView({ story, narrative, categories, catalog, isDemo }: StoryBundle & { catalog: WardrobeCatalog; isDemo: boolean }) {
  const scope = { storyId: story.id };
  const playableCount = narrative?.chapters.length ?? 0;
  const playable = playableCount > 0;

  return (
    <article>
      <div className="relative isolate">
        <div className="absolute inset-x-0 top-0 -z-10 h-[26rem] overflow-hidden md:h-[34rem]">
          <AssetImage asset={story.backdropAsset} eager />
          <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/60 to-ink-950/20" />
        </div>

        <div className="container-page pt-5">
          <Link href={routes.stories} className="glass inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold">
            <Icon name="arrowLeft" className="size-4" /> Histoires
          </Link>

          <div className="mt-24 grid gap-6 md:mt-20 md:grid-cols-[16rem_1fr] md:items-end md:gap-10 lg:grid-cols-[19rem_1fr]">
            <div className="relative aspect-[3/4] w-36 overflow-hidden rounded-2xl shadow-2xl ring-1 ring-white/15 md:w-full" style={{ boxShadow: `0 25px 70px -25px ${story.accentColor}` }}>
              <AssetImage asset={story.coverAsset} alt={`Couverture de ${story.title}`} eager sizes="300px" />
            </div>
            <div>
              <div className="flex flex-wrap gap-2">
                {categoryNames(story, categories).map((name) => (
                  <Badge key={name}>{name}</Badge>
                ))}
                <Badge tone={story.status === "upcoming" ? "soon" : "neutral"}>{storyStatusLabels[story.status]}</Badge>
              </div>
              <h1 className="mt-4 font-display text-4xl leading-[1.05] font-medium tracking-tight text-balance md:text-6xl">{story.title}</h1>
              <p className="mt-3 font-display text-lg text-cream-100/90 italic md:text-xl">{story.tagline}</p>
              <p className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-cream-300">
                <span className="flex items-center gap-1.5"><Icon name="pin" className="size-4" />{formatLocation(story.location)}</span>
                <span className="flex items-center gap-1.5"><Icon name="stories" className="size-4" />{pluralize(story.chapterCount, "chapitre")}</span>
                {story.estimatedMinutes && <span className="flex items-center gap-1.5"><Icon name="clock" className="size-4" />{formatDuration(story.estimatedMinutes)}</span>}
                {story.metadata?.author && <span className="flex items-center gap-1.5"><Icon name="pen" className="size-4" />{story.metadata.author}</span>}
                {story.metadata?.audience && <span className="flex items-center gap-1.5"><Icon name="users" className="size-4" />{story.metadata.audience}</span>}
              </p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
                {playable ? (
                  <StartButton {...scope} slug={story.slug} />
                ) : (
                  <Button disabled className="sm:px-8"><Icon name="lock" className="size-4" /> Bientôt disponible</Button>
                )}
                <Button variant="secondary" disabled title="L'ajout à votre liste sera disponible prochainement">
                  <Icon name="bookmark" className="size-4" /> Sauvegarder · bientôt
                </Button>
              </div>
              {playable && isDemo && (
                <p className="mt-3 text-xs text-cream-400">
                  {playableCount > 1 ? `${playableCount} courts chapitres de démonstration sont jouables.` : "Ouvre un court extrait de démonstration du premier chapitre."}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="container-page">
        <Section title="Synopsis">
          <p className="max-w-3xl text-base leading-8 text-cream-100/85 md:text-lg md:leading-9 whitespace-pre-line">{story.synopsis}</p>
          <ul className="mt-5 flex flex-wrap gap-2">
            {story.tags.map((tag) => (
              <li key={tag} className="rounded-full border border-white/10 px-3 py-1 text-xs text-cream-300">{tag}</li>
            ))}
          </ul>
        </Section>

        {story.characters.length > 0 && (
        <Section title="Personnages">
          <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
            {story.characters.map((character) => (
              <li key={character.id} className="[&>article]:h-full">
                <CharacterCard character={character} catalog={catalog} accent={story.accentColor} />
              </li>
            ))}
          </ul>
        </Section>
        )}

        {story.chapters.length > 0 && (
          <Section title="Chapitres" className="max-w-3xl">
            <PlayerChapterList {...scope} chapters={story.chapters} slug={story.slug} isPreview={isDemo} />
          </Section>
        )}

        {narrative && narrative.endings.length > 0 && (
          <PlayerEndings {...scope} endings={narrative.endings.map(({ id, title, kind }) => ({ id, title, kind }))} />
        )}
      </div>
    </article>
  );
}
