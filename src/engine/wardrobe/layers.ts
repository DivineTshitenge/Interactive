import type { CharacterAppearance, CharacterBody, GraphicLayer, LayerDepth, WardrobeItem } from "./types";

/** Gabarit commun à tous les calques, en unités de référence. */
export const CHARACTER_CANVAS = { width: 400, height: 1000 } as const;

/** Ordre d'empilement, de l'arrière vers l'avant. */
export const LAYER_ORDER: readonly LayerDepth[] = [
  "hair_back",
  "body",
  "shoes",
  "clothing",
  "clothing_outer",
  "accessory_body",
  "hair_front",
  "accessory_head",
];

export function sortLayers(layers: readonly GraphicLayer[]): GraphicLayer[] {
  return [...layers].sort((a, b) => LAYER_ORDER.indexOf(a.depth) - LAYER_ORDER.indexOf(b.depth));
}

/** Vrai si le calque a un placement explicite sur le gabarit. */
export function hasPlacement(layer: GraphicLayer): boolean {
  return layer.x !== undefined || layer.y !== undefined || layer.width !== undefined || layer.height !== undefined;
}

/** Assemble les calques d'un personnage dans l'ordre de rendu. */
export function composeLayers(
  appearance: CharacterAppearance,
  bodies: readonly CharacterBody[],
  items: readonly WardrobeItem[],
): GraphicLayer[] {
  const body = bodies.find((b) => b.id === appearance.bodyId);
  if (!body) return [];

  const worn = Object.values(appearance.outfit).flatMap((itemId) => {
    const item = items.find((i) => i.id === itemId);
    return item && item.compatibleBodies.includes(body.id) ? item.layers : [];
  });

  return sortLayers([...body.layers, ...worn, ...(appearance.customLayers ?? [])]);
}
