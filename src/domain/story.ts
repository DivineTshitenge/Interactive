import type { AssetKey, Id, IsoDate } from "./common";
import type { CharacterAppearance } from "@/engine/wardrobe/types";

export type StoryStatus = "ongoing" | "completed" | "upcoming";

export interface Category {
  id: Id;
  slug: string;
  label: string;
}

/** Expression faciale ou pose d'un personnage, choisie dans la mise en scène. */
export interface CharacterVariant {
  id: Id;
  label: string;
  asset: AssetKey;
}

export interface CharacterVisuals {
  /** Portrait affiché sur la page de l'histoire. */
  portrait?: AssetKey;
  /** Illustration en pied utilisée sur scène quand le personnage n'a pas de tenue du dressing. */
  sprite?: AssetKey;
  expressions?: CharacterVariant[];
  poses?: CharacterVariant[];
}

export interface Character extends CharacterVisuals {
  id: Id;
  name: string;
  role: string;
  bio: string;
  /** Vrai pour le personnage incarné par le joueur. */
  isPlayable: boolean;
  appearance: CharacterAppearance;
  age?: number;
  personality?: string;
}

export interface ChapterSummary {
  id: Id;
  number: number;
  title: string;
  summary: string;
  durationMinutes: number;
  /** Faux tant que le contenu du chapitre n'est pas disponible. */
  isAvailable: boolean;
}

/** Version allégée utilisée dans les listes. */
export interface StorySummary {
  id: Id;
  slug: string;
  title: string;
  tagline: string;
  categoryIds: Id[];
  location: { city: string; district?: string };
  status: StoryStatus;
  coverAsset: AssetKey;
  bannerAsset: AssetKey;
  /** Couleur d'ambiance propre à l'histoire. */
  accentColor: string;
  chapterCount: number;
  publishedAt: IsoDate;
  isFeatured: boolean;
  isRecommended: boolean;
  estimatedMinutes?: number;
  /** Renseigné pour les histoires publiées depuis le Studio. */
  isDemo?: boolean;
}

/** Métadonnées libres. `author` et `audience` sont affichées aux joueurs. */
export type StoryMetadata = Record<string, string>;

export interface Story extends StorySummary {
  /** Décor d'arrière-plan de la page de détails. */
  backdropAsset: AssetKey;
  synopsis: string;
  tags: string[];
  characters: Character[];
  chapters: ChapterSummary[];
  metadata?: StoryMetadata;
}

export interface StoryFilters {
  query?: string;
  categoryId?: Id | null;
  city?: string | null;
  status?: StoryStatus | null;
  sort?: "recent" | "title";
}
