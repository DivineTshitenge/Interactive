import type { Id } from "@/domain/common";
import { findStat, getStat, initialStats, updateStat, type StatDefinition, type StatValues } from "@/engine/stats";

/** Statistiques relationnelles par personnage : { personnage: { statistique: valeur } }. */
export type Relationships = Record<Id, StatValues>;

export const RELATIONSHIP_MIN = -100;
export const RELATIONSHIP_MAX = 100;

/** Jeu de statistiques proposé par défaut. Chaque histoire peut définir le sien. */
export const DEFAULT_RELATIONSHIP_STATS: readonly StatDefinition[] = [
  { id: "affection", label: "Affection", min: RELATIONSHIP_MIN, max: RELATIONSHIP_MAX, initial: 0 },
  { id: "trust", label: "Confiance", min: RELATIONSHIP_MIN, max: RELATIONSHIP_MAX, initial: 0 },
  { id: "friendship", label: "Amitié", min: RELATIONSHIP_MIN, max: RELATIONSHIP_MAX, initial: 0 },
  { id: "rivalry", label: "Rivalité", min: 0, max: RELATIONSHIP_MAX, initial: 0 },
];

export type RelationshipTier = "hostile" | "distant" | "neutral" | "friendly" | "close";

/** Sans statistique précisée, la première définie par l'histoire est utilisée. */
export function resolveRelationshipStat(definitions: readonly StatDefinition[], stat?: Id): StatDefinition | undefined {
  return stat === undefined ? definitions[0] : findStat(definitions, stat);
}

export function initialRelationships(definitions: readonly StatDefinition[], overrides: Relationships = {}): Relationships {
  return Object.fromEntries(Object.entries(overrides).map(([id, values]) => [id, initialStats(definitions, values)]));
}

export function getAffinity(
  relationships: Relationships,
  characterId: Id,
  stat?: Id,
  definitions: readonly StatDefinition[] = DEFAULT_RELATIONSHIP_STATS,
): number {
  const definition = resolveRelationshipStat(definitions, stat);
  return definition ? getStat(relationships[characterId], definition) : 0;
}

export function adjustAffinity(
  relationships: Relationships,
  characterId: Id,
  delta: number,
  stat?: Id,
  definitions: readonly StatDefinition[] = DEFAULT_RELATIONSHIP_STATS,
): Relationships {
  const definition = resolveRelationshipStat(definitions, stat);
  if (!definition) return relationships;
  const current = relationships[characterId] ?? initialStats(definitions);
  return { ...relationships, [characterId]: updateStat(current, definitions, definition.id, { delta }) };
}

export function getTier(value: number): RelationshipTier {
  if (value <= -50) return "hostile";
  if (value < -10) return "distant";
  if (value <= 10) return "neutral";
  if (value < 50) return "friendly";
  return "close";
}
