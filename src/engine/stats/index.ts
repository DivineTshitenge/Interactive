import type { Id } from "@/domain/common";

/** Définition d'une statistique numérique, propre à une histoire. */
export interface StatDefinition {
  id: Id;
  label: string;
  min: number;
  max: number;
  initial: number;
  /** Masquée dans le journal du joueur et sans notification. */
  hidden?: boolean;
}

export type StatValues = Record<Id, number>;

export function findStat(definitions: readonly StatDefinition[], id: Id): StatDefinition | undefined {
  return definitions.find((d) => d.id === id);
}

export function clampStat(definition: StatDefinition, value: number): number {
  return Math.min(definition.max, Math.max(definition.min, value));
}

export function initialStats(definitions: readonly StatDefinition[], overrides: StatValues = {}): StatValues {
  return Object.fromEntries(definitions.map((d) => [d.id, clampStat(d, overrides[d.id] ?? d.initial)]));
}

export function getStat(values: StatValues | undefined, definition: StatDefinition): number {
  return values?.[definition.id] ?? definition.initial;
}

/** Applique une variation ou une valeur absolue. Une statistique inconnue est ignorée. */
export function updateStat(
  values: StatValues,
  definitions: readonly StatDefinition[],
  id: Id,
  change: { delta?: number; value?: number },
): StatValues {
  const definition = findStat(definitions, id);
  if (!definition) return values;
  const next = (change.value ?? getStat(values, definition)) + (change.delta ?? 0);
  return { ...values, [id]: clampStat(definition, next) };
}

export function inRange(value: number, min?: number, max?: number): boolean {
  return (min === undefined || value >= min) && (max === undefined || value <= max);
}

/** Position de la valeur entre 0 et 1. */
export function statRatio(definition: StatDefinition, value: number): number {
  const span = definition.max - definition.min;
  return span > 0 ? (clampStat(definition, value) - definition.min) / span : 0;
}
