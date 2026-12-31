import type { AssetKey, Id } from "@/domain/common";
import type { Price } from "@/engine/economy/types";

/** Les cinq familles de couches graphiques d'un personnage. */
export type LayerKind = "body" | "clothing" | "shoes" | "hair" | "accessory";

/**
 * Plans de profondeur. Un même article peut fournir plusieurs calques :
 * une coiffure longue a un calque derrière le corps et un devant le visage.
 */
export type LayerDepth =
  | "hair_back"
  | "body"
  | "shoes"
  | "clothing"
  | "clothing_outer"
  | "accessory_body"
  | "hair_front"
  | "accessory_head";

export interface GraphicLayer {
  depth: LayerDepth;
  /** Image transparente alignée sur le gabarit commun (CHARACTER_CANVAS). */
  asset: AssetKey;
  /** Placement facultatif, en unités du gabarit 400 × 1000. Absent : le calque couvre tout le gabarit. */
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}

export type WardrobeCategory = Exclude<LayerKind, "body">;

/** Classement plus fin, utilisé par le Studio. Les articles existants restent dans leur catégorie. */
export type WardrobeGroup = "top" | "bottom" | "dress" | "jacket" | "shoes" | "hair" | "jewelry" | "bag" | "glasses" | "other";

/** Emplacement d'équipement. Un seul article par emplacement. */
export type OutfitSlot = "outfit" | "shoes" | "hair" | "head" | "neck" | "hand" | "top" | "bottom" | "dress" | "jacket" | "bag" | "glasses";

export interface WardrobeItem {
  id: Id;
  name: string;
  category: WardrobeCategory;
  slot: OutfitSlot;
  layers: GraphicLayer[];
  /** Gabarits de corps compatibles. */
  compatibleBodies: Id[];
  price: Price | null;
  group?: WardrobeGroup;
  /** Retiré des nouvelles propositions, sans effacer les tenues déjà enregistrées. */
  archived?: boolean;
}

export interface CharacterBody {
  id: Id;
  name: string;
  /** Silhouette de référence partagée par les calques. */
  rig: "a" | "b";
  layers: GraphicLayer[];
}

/** Tenue composée : un article par emplacement. */
export type Outfit = Partial<Record<OutfitSlot, Id>>;

export interface SavedOutfit {
  id: Id;
  playerId: Id;
  name: string;
  bodyId: Id;
  items: Outfit;
}

export interface CharacterAppearance {
  bodyId: Id;
  outfit: Outfit;
  /** Calques propres au personnage, issus de la médiathèque du Studio. */
  customLayers?: GraphicLayer[];
  /** Look déjà composé, affiché à la place des calques. */
  lookId?: Id;
  /** Illustration de base montrée tant qu'aucun look n'est choisi. */
  baseAsset?: AssetKey;
}

/** Look terminé : une illustration complète, pas un calque de vêtement. */
export interface CharacterLook {
  id: Id;
  name: string;
  asset: AssetKey;
  archived?: boolean;
}
