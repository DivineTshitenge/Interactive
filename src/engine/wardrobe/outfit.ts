import type { Id } from "@/domain/common";
import type { Outfit, OutfitSlot, WardrobeCategory, WardrobeItem } from "./types";

export const WARDROBE_CATEGORIES: readonly WardrobeCategory[] = ["clothing", "shoes", "hair", "accessory"];

/** Emplacements qui doivent toujours être occupés. */
export const REQUIRED_SLOTS: readonly OutfitSlot[] = ["outfit", "hair"];

export function isCompatible(item: WardrobeItem, bodyId: Id): boolean {
  return item.compatibleBodies.includes(bodyId);
}

export function equip(outfit: Outfit, item: WardrobeItem, bodyId: Id): Outfit {
  return isCompatible(item, bodyId) ? { ...outfit, [item.slot]: item.id } : outfit;
}

export function unequip(outfit: Outfit, slot: OutfitSlot): Outfit {
  if (REQUIRED_SLOTS.includes(slot)) return outfit;
  const next = { ...outfit };
  delete next[slot];
  return next;
}

export function isEquipped(outfit: Outfit, item: WardrobeItem): boolean {
  return outfit[item.slot] === item.id;
}

export function itemsFor(items: readonly WardrobeItem[], category: WardrobeCategory, bodyId: Id): WardrobeItem[] {
  return items.filter((item) => !item.archived && item.category === category && isCompatible(item, bodyId));
}

export const WARDROBE_GROUPS = ["top", "bottom", "dress", "jacket", "shoes", "hair", "jewelry", "bag", "glasses", "other"] as const;

export function groupOf(item: WardrobeItem): (typeof WARDROBE_GROUPS)[number] {
  if (item.group) return item.group;
  if (item.slot === "shoes") return "shoes";
  if (item.slot === "hair") return "hair";
  if (item.slot === "bag") return "bag";
  if (item.slot === "glasses" || item.slot === "head") return "glasses";
  if (item.slot === "jacket") return "jacket";
  if (item.slot === "top") return "top";
  if (item.slot === "bottom") return "bottom";
  if (item.slot === "dress" || item.slot === "outfit") return "dress";
  if (item.category === "accessory") return "jewelry";
  return "other";
}
