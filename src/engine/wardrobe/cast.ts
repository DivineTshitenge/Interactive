import type { AssetKey, Id } from "@/domain/common";
import type { Character, CharacterVariant } from "@/domain/story";
import type { StageCharacter } from "@/engine/narrative/types";
import { composeLayers } from "./layers";
import { findLook } from "./looks";
import type { CharacterBody, CharacterLook, GraphicLayer, WardrobeItem } from "./types";

export interface CastMember {
  id: Id;
  name: string;
  layers: GraphicLayer[];
  sprite?: AssetKey;
  expressions?: CharacterVariant[];
  poses?: CharacterVariant[];
  appearance?: Character["appearance"];
  /** Illustration du look choisi, affichée à la place des calques. */
  lookAsset?: string;
  isPlayable?: boolean;
}

export type CastVisual = { kind: "layers"; layers: GraphicLayer[] } | { kind: "image"; asset: AssetKey } | null;

type CastCatalog = { bodies: readonly CharacterBody[]; items: readonly WardrobeItem[]; looks?: readonly CharacterLook[] };

function lookOf(appearance: Character["appearance"] | undefined, looks: readonly CharacterLook[] | undefined): string | undefined {
  return findLook(looks, appearance?.lookId)?.asset;
}

export function buildCast(characters: readonly Character[], catalog: CastCatalog): CastMember[] {
  return characters.map((c) => {
    const lookAsset = lookOf(c.appearance, catalog.looks);
    return {
      id: c.id,
      name: c.name,
      layers: composeLayers(c.appearance, catalog.bodies, catalog.items),
      ...(c.sprite ? { sprite: c.sprite } : {}),
      ...(c.expressions?.length ? { expressions: c.expressions } : {}),
      ...(c.poses?.length ? { poses: c.poses } : {}),
      appearance: c.appearance,
      ...(lookAsset ? { lookAsset } : {}),
      ...(c.isPlayable ? { isPlayable: true } : {}),
    };
  });
}

/** Recalcule les calques d'après la tenue en cours, sans perdre expressions et poses. */
export function dressCast(
  cast: readonly CastMember[],
  appearances: Record<Id, Character["appearance"] | undefined>,
  catalog: CastCatalog,
): CastMember[] {
  return cast.map((member) => {
    const appearance = appearances[member.id] ?? member.appearance;
    if (!appearance) return member;
    const lookAsset = lookOf(appearance, catalog.looks);
    const next = { ...member, appearance, layers: composeLayers(appearance, catalog.bodies, catalog.items) };
    if (lookAsset) next.lookAsset = lookAsset;
    else delete next.lookAsset;
    return next;
  });
}

/** L'expression choisie prime sur la pose, puis sur la tenue du dressing. */
export function resolveCastVisual(member: CastMember, staged: Pick<StageCharacter, "expression" | "pose" | "illustration">): CastVisual {
  if (staged.illustration) return { kind: "image", asset: staged.illustration };
  const variant =
    (staged.expression && member.expressions?.find((v) => v.id === staged.expression)?.asset) ||
    (staged.pose && member.poses?.find((v) => v.id === staged.pose)?.asset);
  if (variant) return { kind: "image", asset: variant };
  if (member.lookAsset) return { kind: "image", asset: member.lookAsset };
  if (member.layers.length > 0) return { kind: "layers", layers: member.layers };
  const fallback = member.sprite || member.poses?.[0]?.asset || member.expressions?.[0]?.asset;
  return fallback ? { kind: "image", asset: fallback } : null;
}
