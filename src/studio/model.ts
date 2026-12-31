import type { AssetKey, Id, IsoDate } from "@/domain/common";
import type { Character, CharacterVisuals, Story, StoryMetadata, StoryStatus } from "@/domain/story";
import type { ChapterScript, NamedStoryEntry, PlayerSetup, StoryNarrative, StoryVariableDefinition } from "@/engine/narrative/types";
import { DEFAULT_RELATIONSHIP_STATS, type Relationships } from "@/engine/relationships";
import type { CharacterAppearance } from "@/engine/wardrobe/types";
import { collectEvents, collectFacts, collectFlags, withOrder } from "./script";

/** Copie de travail d'une histoire, telle qu'échangée avec les fonctions SQL du Studio. */

export type EditorialStatus = "draft" | "in_review" | "published";

export interface StudioCharacter {
  id: Id;
  name: string;
  age: number | null;
  role: string;
  bio: string;
  personality: string;
  isPlayable: boolean;
  appearance: CharacterAppearance;
  visuals: CharacterVisuals;
}

export interface StudioChapter {
  id: Id;
  title: string;
  summary: string;
  durationMinutes: number;
  isAvailable: boolean;
  script: ChapterScript | null;
}

export interface FlagDefinition {
  id: string;
  label: string;
}

export interface NarrativeRules extends Pick<StoryNarrative, "stats" | "relationshipStats" | "endings"> {
  initialRelationships: Relationships;
  /** Variables vrai/faux déclarées pour l'éditeur. Le moteur n'a besoin que de leur identifiant. */
  flags: FlagDefinition[];
  /** Variables d'histoire typées (nombre, booléen, texte). */
  variables: StoryVariableDefinition[];
  /** Événements nommés, notés par `record_event`. */
  events: NamedStoryEntry[];
  /** Faits que les personnages peuvent apprendre. */
  facts: NamedStoryEntry[];
  playerSetup?: PlayerSetup;
}

export interface StudioStory {
  id: Id;
  slug: string;
  title: string;
  tagline: string;
  synopsis: string;
  city: string;
  district: string;
  editorialStatus: EditorialStatus;
  releaseStatus: StoryStatus;
  coverAsset: AssetKey;
  bannerAsset: AssetKey;
  backdropAsset: AssetKey;
  accentColor: string;
  estimatedMinutes: number | null;
  tags: string[];
  categoryIds: Id[];
  isFeatured: boolean;
  isRecommended: boolean;
  isDemo: boolean;
  metadata: StoryMetadata;
  rules: NarrativeRules;
  characters: StudioCharacter[];
  chapters: StudioChapter[];
  revision: number;
  publishedRevision: number | null;
  publishedAt: IsoDate | null;
  updatedAt: IsoDate;
}

export type StudioCharacterSummary = Omit<StudioCharacter, "bio" | "personality">;

export interface StudioStorySummary
  extends Pick<StudioStory, "id" | "slug" | "title" | "tagline" | "coverAsset" | "editorialStatus" | "releaseStatus" | "revision" | "publishedRevision" | "updatedAt" | "city" | "categoryIds"> {
  chapterCount: number;
  characters: StudioCharacterSummary[];
}

export interface StudioListing {
  stories: StudioStorySummary[];
  overrides: { id: Id; slug: string }[];
}

export const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,79}$/;
export const INTERNAL_NOTES = "internalNotes";

export function slugify(value: string, max = 60): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/, "");
}

/** Identifiant aléatoire. `crypto.randomUUID` est indisponible en HTTP sur le réseau local. */
export function randomId(length = 10): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => (b % 36).toString(36)).join("");
}

export function uniqueSlug(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  const root = slugify(base) || "histoire";
  let slug = root;
  for (let i = 2; used.has(slug); i++) slug = `${root}-${i}`;
  return slug;
}

export function emptyRules(): NarrativeRules {
  return { stats: [], relationshipStats: DEFAULT_RELATIONSHIP_STATS.map((s) => ({ ...s })), initialRelationships: {}, endings: [], flags: [], variables: [], events: [], facts: [] };
}

export function createStory(title: string, takenSlugs: Iterable<string> = []): StudioStory {
  return {
    // Identifiant aléatoire : une nouvelle histoire n'hérite jamais de la progression d'une histoire supprimée.
    id: `${slugify(title, 40) || "histoire"}-${randomId(8)}`,
    slug: uniqueSlug(title, takenSlugs),
    title: title.trim(),
    tagline: "",
    synopsis: "",
    city: "",
    district: "",
    editorialStatus: "draft",
    releaseStatus: "ongoing",
    coverAsset: "",
    bannerAsset: "",
    backdropAsset: "",
    accentColor: "#f7a54a",
    estimatedMinutes: null,
    tags: [],
    categoryIds: [],
    isFeatured: false,
    isRecommended: false,
    isDemo: false,
    metadata: {},
    rules: emptyRules(),
    characters: [],
    chapters: [],
    revision: 0,
    publishedRevision: null,
    publishedAt: null,
    updatedAt: new Date().toISOString(),
  };
}

export function createCharacter(name: string): StudioCharacter {
  return {
    id: `${slugify(name, 30) || "perso"}-${randomId(6)}`,
    name: name.trim(),
    age: null,
    role: "",
    bio: "",
    personality: "",
    isPlayable: false,
    appearance: { bodyId: "", outfit: {} },
    visuals: {},
  };
}

export function duplicateStory(source: StudioStory, takenSlugs: Iterable<string>): StudioStory {
  const copy = structuredClone(source);
  const title = `${source.title.slice(0, 110)} (copie)`;
  const fresh = createStory(title, takenSlugs);
  return {
    ...copy,
    id: fresh.id,
    slug: fresh.slug,
    title,
    editorialStatus: "draft",
    isFeatured: false,
    isRecommended: false,
    revision: 0,
    publishedRevision: null,
    publishedAt: null,
    updatedAt: fresh.updatedAt,
    chapters: copy.chapters.map((c) => ({ ...c, script: c.script && { ...c.script, storyId: fresh.id } })),
  };
}

/** Complète un document lu en base. */
export function normalizeStory(raw: StudioStory): StudioStory {
  const rules: Partial<NarrativeRules> = raw.rules ?? {};
  const chapters = raw.chapters.map((c) => ({ ...c, script: c.script && withOrder(c.script) }));
  const scripts = chapters.flatMap((c) => c.script ?? []);
  const flags = [...(rules.flags ?? [])];
  for (const id of collectFlags(scripts)) {
    if (!flags.some((f) => f.id === id)) flags.push({ id, label: id });
  }
  const named = (list: NamedStoryEntry[] | undefined, used: Id[]) => {
    const next = [...(list ?? [])];
    for (const id of used) if (!next.some((e) => e.id === id)) next.push({ id, label: id });
    return next;
  };
  return {
    ...raw,
    metadata: raw.metadata ?? {},
    chapters,
    rules: {
      stats: rules.stats ?? [],
      relationshipStats: rules.relationshipStats ?? [],
      initialRelationships: rules.initialRelationships ?? {},
      endings: rules.endings ?? [],
      flags,
      variables: rules.variables ?? [],
      events: named(rules.events, collectEvents(scripts)),
      facts: named(rules.facts, collectFacts(scripts)),
      ...(rules.playerSetup ? { playerSetup: rules.playerSetup } : {}),
    },
  };
}

/** Reprend une histoire embarquée en conservant tous ses identifiants. */
export function fromBundledStory(story: Story, narrative: StoryNarrative | null): StudioStory {
  const base = createStory(story.title);
  return normalizeStory({
    ...base,
    id: story.id,
    slug: story.slug,
    title: story.title,
    tagline: story.tagline,
    synopsis: story.synopsis,
    city: story.location.city,
    district: story.location.district ?? "",
    editorialStatus: "published",
    releaseStatus: story.status,
    coverAsset: story.coverAsset,
    bannerAsset: story.bannerAsset,
    backdropAsset: story.backdropAsset,
    accentColor: story.accentColor,
    estimatedMinutes: story.estimatedMinutes ?? null,
    tags: [...story.tags],
    categoryIds: [...story.categoryIds],
    isFeatured: story.isFeatured,
    isRecommended: story.isRecommended,
    isDemo: true,
    publishedAt: story.publishedAt,
    updatedAt: story.publishedAt,
    rules: narrative
      ? {
          stats: narrative.stats,
          relationshipStats: narrative.relationshipStats,
          initialRelationships: narrative.initialRelationships ?? {},
          endings: narrative.endings,
          flags: [],
          variables: narrative.variables ?? [],
          events: narrative.events ?? [],
          facts: narrative.facts ?? [],
          ...(narrative.playerSetup ? { playerSetup: narrative.playerSetup } : {}),
        }
      : emptyRules(),
    characters: story.characters.map((c) => ({
      id: c.id, name: c.name, age: c.age ?? null, role: c.role, bio: c.bio, personality: c.personality ?? "",
      isPlayable: c.isPlayable, appearance: c.appearance, visuals: {},
    })),
    chapters: [...story.chapters]
      .sort((a, b) => a.number - b.number)
      .map((c) => {
        const script = narrative?.chapters.find((s) => s.chapterId === c.id) ?? null;
        return { id: c.id, title: c.title, summary: c.summary, durationMinutes: c.durationMinutes, isAvailable: c.isAvailable && !!script, script };
      }),
  });
}

export function summarize(story: StudioStory): StudioStorySummary {
  const { id, slug, title, tagline, coverAsset, editorialStatus, releaseStatus, revision, publishedRevision, updatedAt, city, categoryIds } = story;
  return {
    id, slug, title, tagline, coverAsset, editorialStatus, releaseStatus, revision, publishedRevision, updatedAt, city, categoryIds,
    chapterCount: story.chapters.length,
    characters: story.characters.map((c) => ({ id: c.id, name: c.name, role: c.role, age: c.age, isPlayable: c.isPlayable, appearance: c.appearance, visuals: c.visuals })),
  };
}

export function toCharacter(c: StudioCharacterSummary & Partial<StudioCharacter>): Character {
  return {
    ...c.visuals,
    id: c.id, name: c.name, role: c.role, bio: c.bio ?? "", isPlayable: c.isPlayable, appearance: c.appearance,
    ...(c.age !== null ? { age: c.age } : {}),
    ...(c.personality ? { personality: c.personality } : {}),
  };
}

/** Même mise en forme que `private.publish_story`, pour la prévisualisation. */
export function toStory(doc: StudioStory): Story {
  const banner = doc.bannerAsset || doc.coverAsset;
  const metadata = { ...doc.metadata };
  delete metadata[INTERNAL_NOTES];
  return {
    id: doc.id,
    slug: doc.slug,
    title: doc.title,
    tagline: doc.tagline,
    categoryIds: doc.categoryIds,
    location: { city: doc.city, ...(doc.district ? { district: doc.district } : {}) },
    status: doc.releaseStatus,
    coverAsset: doc.coverAsset,
    bannerAsset: banner,
    backdropAsset: doc.backdropAsset || banner,
    accentColor: doc.accentColor,
    chapterCount: doc.chapters.length,
    publishedAt: (doc.publishedAt ?? doc.updatedAt).slice(0, 10),
    isFeatured: doc.isFeatured,
    isRecommended: doc.isRecommended,
    isDemo: doc.isDemo,
    ...(doc.estimatedMinutes !== null ? { estimatedMinutes: doc.estimatedMinutes } : {}),
    synopsis: doc.synopsis,
    tags: doc.tags,
    metadata,
    characters: doc.characters.map(toCharacter),
    chapters: doc.chapters.map((c, i) => ({ id: c.id, number: i + 1, title: c.title, summary: c.summary, durationMinutes: c.durationMinutes, isAvailable: c.isAvailable })),
  };
}

/** Scénario au format du moteur. Par défaut, seuls les chapitres jouables sont inclus. */
export function toNarrative(doc: StudioStory, include: (c: StudioChapter) => boolean = (c) => c.isAvailable): StoryNarrative {
  const { stats, relationshipStats, initialRelationships, endings, playerSetup, variables, events, facts } = doc.rules;
  return {
    storyId: doc.id,
    schemaVersion: 2,
    stats,
    relationshipStats,
    initialRelationships,
    endings,
    chapters: doc.chapters.flatMap((c) => (c.script && include(c) ? [c.script] : [])),
    ...(playerSetup ? { playerSetup } : {}),
    ...(variables?.length ? { variables } : {}),
    ...(events?.length ? { events } : {}),
    ...(facts?.length ? { facts } : {}),
  };
}

const inRange = (v: number, min: number, max: number) => Number.isInteger(v) && v >= min && v <= max;

/** Erreurs qui empêchent l'enregistrement, alignées sur les contraintes SQL. */
export function checkDraft(doc: StudioStory, reservedSlugs: readonly string[] = []): string[] {
  const errors: string[] = [];
  if (!doc.title.trim()) errors.push("Le titre de l'histoire est obligatoire.");
  if (!SLUG_PATTERN.test(doc.slug)) errors.push("L'adresse ne peut contenir que des minuscules, des chiffres et des tirets.");
  else if (reservedSlugs.includes(doc.slug)) errors.push("Cette adresse est déjà utilisée par une autre histoire.");
  if (doc.estimatedMinutes !== null && !inRange(doc.estimatedMinutes, 1, 10000)) errors.push("La durée estimée doit être comprise entre 1 et 10 000 minutes.");
  if (doc.tags.length > 20) errors.push("20 mots-clés au maximum.");
  for (const c of doc.characters) {
    if (!c.name.trim()) errors.push("Chaque personnage doit avoir un nom.");
    if (c.age !== null && !inRange(c.age, 0, 10000)) errors.push(`Âge invalide pour ${c.name || "un personnage"}.`);
  }
  doc.chapters.forEach((c, i) => {
    if (!c.title.trim()) errors.push(`Le chapitre ${i + 1} doit avoir un titre.`);
    if (!inRange(c.durationMinutes, 1, 1000)) errors.push(`La durée du chapitre ${i + 1} doit être comprise entre 1 et 1 000 minutes.`);
  });
  return [...new Set(errors)];
}
