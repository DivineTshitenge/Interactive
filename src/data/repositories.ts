import type { Id } from "@/domain/common";
import type { SavedStory } from "@/domain/player";
import type { Category, Story, StorySummary } from "@/domain/story";
import type { Wallet } from "@/engine/economy/types";
import type { ChapterScript, StoryNarrative } from "@/engine/narrative/types";
import type { CharacterAppearance, CharacterBody, CharacterLook, WardrobeItem } from "@/engine/wardrobe/types";

/**
 * Contrats d'accès aux données. Les pages ne dépendent que de ces interfaces.
 * Brancher Supabase revient à fournir une autre implémentation.
 */

export interface StoryRepository {
  listCategories(): Promise<Category[]>;
  listStories(): Promise<StorySummary[]>;
  getStoryBySlug(slug: string): Promise<Story | null>;
  /** Scénario complet d'une histoire, ou `null` si aucun chapitre n'est jouable. */
  getNarrative(storyId: Id): Promise<StoryNarrative | null>;
  getChapterScript(chapterId: Id): Promise<ChapterScript | null>;
}

export interface WardrobeCatalog {
  bodies: CharacterBody[];
  items: WardrobeItem[];
  /** Looks déjà composés, proposés tels quels. */
  looks?: CharacterLook[];
  /** Illustration centrale affichée avant le choix d'un look. */
  baseAsset?: string;
}

export interface WardrobeRepository {
  getCatalog(): Promise<WardrobeCatalog>;
  getDefaultAppearance(): Promise<CharacterAppearance>;
}

/** La progression passe par `ProgressRepository` (src/data/progress) et le profil par src/data/supabase. */
export interface PlayerRepository {
  listSavedStories(): Promise<SavedStory[]>;
  /** `null` tant qu'aucun portefeuille n'existe pour le joueur. */
  getWallet(): Promise<Wallet | null>;
}

export interface Repositories {
  source: "demo" | "supabase";
  stories: StoryRepository;
  wardrobe: WardrobeRepository;
  player: PlayerRepository;
}
