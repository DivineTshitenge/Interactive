import type { AssetKey, Id } from "@/domain/common";
import type { CharacterAppearance, CharacterLook } from "./types";

export const DEFAULT_BASE_ASSET = "looks/base.png";

export const BUNDLED_LOOKS: CharacterLook[] = [
  { id: "look-robe-fleurie", name: "Robe fleurie", asset: "looks/robe-fleurie.png" },
  { id: "look-tailleur", name: "Tailleur", asset: "looks/tailleur.png" },
  { id: "look-maison", name: "Tenue de maison", asset: "looks/maison.png" },
  { id: "look-ville", name: "Tenue de ville", asset: "looks/ville.png" },
];

export function findLook(looks: readonly CharacterLook[] | undefined, lookId: Id | undefined): CharacterLook | undefined {
  if (!lookId) return undefined;
  return looks?.find((look) => look.id === lookId);
}

/** Image à afficher : le look choisi, sinon l'illustration de base. */
export function lookAsset(appearance: CharacterAppearance | undefined, looks: readonly CharacterLook[] | undefined, baseAsset?: AssetKey): AssetKey | undefined {
  return findLook(looks, appearance?.lookId)?.asset ?? appearance?.baseAsset ?? baseAsset;
}
