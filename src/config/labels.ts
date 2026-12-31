import type { StoryStatus } from "@/domain/story";
import type { MediaCategory } from "@/data/supabase/media-repository";
import type { Ambiance, EndingKind, KnowledgeSource, StoryVariableKind } from "@/engine/narrative/types";
import type { EditorialStatus } from "@/studio/model";
import type { Currency } from "@/engine/economy/types";
import type { LayerDepth, WardrobeCategory } from "@/engine/wardrobe/types";

export const storyStatusLabels: Record<StoryStatus, string> = {
  ongoing: "En cours",
  completed: "Terminée",
  upcoming: "Bientôt",
};

export const editorialStatusLabels: Record<EditorialStatus, string> = {
  draft: "Brouillon",
  in_review: "En révision",
  published: "Publiée",
};

export const mediaCategoryLabels: Record<MediaCategory, string> = {
  characters: "Personnages",
  expressions: "Expressions",
  poses: "Poses",
  backgrounds: "Décors",
  covers: "Couvertures",
  clothing: "Vêtements",
  accessories: "Accessoires",
  sounds: "Sons",
  music: "Musiques",
  ambience: "Ambiances",
  sfx: "Effets sonores",
  videos: "Vidéos",
  places: "Lieux",
};

export const ambianceLabels: Record<Ambiance, string> = {
  warm: "Chaleureuse",
  night: "Nocturne",
  tense: "Tendue",
  dreamy: "Onirique",
  melancholy: "Mélancolique",
};

export const endingKindLabels: Record<EndingKind, string> = {
  good: "Fin heureuse",
  neutral: "Fin douce-amère",
  bad: "Fin sombre",
  secret: "Fin secrète",
};

export const knowledgeSourceLabels: Record<KnowledgeSource, string> = {
  witnessed: "A vu",
  told: "On lui a dit",
  present: "Était présent",
};

export const variableKindLabels: Record<StoryVariableKind, string> = {
  number: "Nombre",
  boolean: "Vrai / faux",
  text: "Texte",
};

export const currencyLabels: Record<Currency, string> = {
  coins: "Pièces",
  diamonds: "Diamants",
};

export const wardrobeCategoryLabels: Record<WardrobeCategory, string> = {
  clothing: "Vêtements",
  shoes: "Chaussures",
  hair: "Coiffures",
  accessory: "Accessoires",
};

export const layerLabels: Record<LayerDepth, string> = {
  hair_back: "Cheveux (arrière)",
  body: "Corps",
  shoes: "Chaussures",
  clothing: "Vêtements",
  clothing_outer: "Veste",
  accessory_body: "Accessoire",
  hair_front: "Cheveux",
  accessory_head: "Accessoire",
};
