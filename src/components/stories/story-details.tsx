import Link from "next/link";
import { LayeredCharacter, PORTRAIT_CROP } from "@/components/character/layered-character";
import { AssetImage } from "@/components/ui/asset-image";
import { Badge } from "@/components/ui/badge";
import { Icon } from "@/components/ui/icon";
import { routes } from "@/config/site";
import type { WardrobeCatalog } from "@/data/repositories";
import type { ChapterSummary, Character } from "@/domain/story";
import { getChapterState, type ChapterState, type StoryProgress } from "@/engine/progression";
import { composeLayers } from "@/engine/wardrobe/layers";
import { findLook } from "@/engine/wardrobe/looks";

/** Portrait carré : image dédiée, tenue du dressing ou initiale. */
export function CharacterPortrait({ character, catalog }: { character: Character; catalog: WardrobeCatalog }) {
  const label = `Portrait de ${character.name}`;
  const layers = composeLayers(character.appearance, catalog.bodies, catalog.items);
  const look = findLook(catalog.looks, character.appearance.lookId)?.asset;
  const image = character.portrait || look || (layers.length ? undefined : character.sprite || character.expressions?.[0]?.asset || character.poses?.[0]?.asset);
  if (image) {
    return (
      <div className="relative aspect-square">
        <AssetImage asset={image} alt={label} sizes="300px" className="object-top" />
      </div>
    );
  }
  if (layers.length) return <LayeredCharacter layers={layers} crop={PORTRAIT_CROP} label={label} />;
  return <div aria-hidden="true" className="grid aspect-square place-items-center font-display text-5xl text-cream-300">{character.name.charAt(0)}</div>;
}

export function CharacterCard({ character, catalog, accent }: { character: Character; catalog: WardrobeCatalog; accent: string }) {
  return (
    <article className="overflow-hidden rounded-2xl border border-white/5 bg-ink-900">
      <div style={{ background: `radial-gradient(circle at 50% 35%, ${accent}66, transparent 70%)` }}>
        <CharacterPortrait character={character} catalog={catalog} />
      </div>
      <div className="p-4">
        {character.isPlayable && <Badge tone="accent" className="mb-2">Vous incarnez</Badge>}
        <h3 className="font-display text-lg leading-tight">
          {character.name}
          {character.age !== undefined && <span className="ml-2 font-sans text-xs text-cream-400">{character.age} ans</span>}
        </h3>
        <p className="mt-0.5 text-xs font-semibold text-ember-300">{character.role}</p>
        <p className="mt-2 text-sm leading-relaxed text-cream-300">{character.bio}</p>
        {character.personality && <p className="mt-2 text-sm leading-relaxed text-cream-400 italic">{character.personality}</p>}
      </div>
    </article>
  );
}

const stateLabels: Record<ChapterState, string> = {
  completed: "Terminé",
  available: "Disponible",
  locked: "Verrouillé",
  unavailable: "À venir",
};

interface ChapterListProps {
  chapters: ChapterSummary[];
  progress: StoryProgress | null;
  slug: string;
  /** En démonstration, seul un court extrait est jouable : la durée estimée est masquée. */
  isPreview?: boolean;
}

export function ChapterList({ chapters, progress, slug, isPreview = false }: ChapterListProps) {
  return (
    <ol className="flex flex-col gap-3">
      {chapters.map((chapter) => {
        const state = getChapterState(chapters, chapter, progress);
        const playable = state === "available" || state === "completed";
        const inProgress = progress?.currentChapterId === chapter.id && progress.checkpoint?.status === "playing";
        const label = inProgress ? "En cours" : stateLabels[state];
        const duration = isPreview ? (chapter.isAvailable ? "Court extrait" : null) : `${chapter.durationMinutes} min`;
        const content = (
          <>
            <span className={`grid size-11 shrink-0 place-items-center rounded-full font-display text-lg ${playable ? "bg-ember text-ink-950" : "bg-ink-700 text-cream-400"}`}>
              {chapter.number}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{chapter.title}</span>
              <span className="mt-0.5 block text-sm text-cream-400">{chapter.summary}</span>
              <span className="mt-1.5 block text-xs text-cream-400 sm:hidden">
                {duration ? `${label} · ${duration}` : label}
              </span>
            </span>
            <span className="hidden text-right text-xs text-cream-400 sm:block">
              <span className="block font-semibold text-cream-300">{label}</span>
              {duration}
            </span>
            <Icon name={playable ? "play" : "lock"} className={`size-4 shrink-0 ${playable ? "text-ember-300" : "text-cream-400"}`} />
          </>
        );
        const base = "flex items-center gap-4 rounded-2xl border p-4";
        return (
          <li key={chapter.id}>
            {playable ? (
              <Link href={routes.chapter(slug, chapter.id)} className={`${base} border-ember-400/30 bg-ink-800 transition hover:border-ember-400/70`}>
                {content}
              </Link>
            ) : (
              <div className={`${base} border-white/5 bg-ink-900/60 opacity-75`}>{content}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
