import type { Id } from "@/domain/common";
import type {
  Consequences,
  GameState,
  KnowledgeRecord,
  KnowledgeSource,
  StoryNarrative,
  StoryVariableDefinition,
  StoryVariableValue,
} from "@/engine/narrative/types";
import { getAffinity, resolveRelationshipStat } from "@/engine/relationships";
import { findStat, getStat } from "@/engine/stats";

export function findVariable(
  definitions: readonly StoryVariableDefinition[] | undefined,
  id: Id,
): StoryVariableDefinition | undefined {
  return definitions?.find((d) => d.id === id);
}

/** Applique les bornes d'une variable numérique et aligne le type sur sa définition. */
export function clampVariable(definition: StoryVariableDefinition, value: StoryVariableValue): StoryVariableValue {
  if (definition.kind === "number") {
    const n = typeof value === "number" && Number.isFinite(value) ? value : Number(definition.initial);
    const finite = Number.isFinite(n) ? n : 0;
    const min = definition.min ?? Number.NEGATIVE_INFINITY;
    const max = definition.max ?? Number.POSITIVE_INFINITY;
    return Math.min(max, Math.max(min, finite));
  }
  if (definition.kind === "boolean") return typeof value === "boolean" ? value : definition.initial === true;
  return typeof value === "string" ? value : String(definition.initial);
}

export function initialVariables(definitions: readonly StoryVariableDefinition[] | undefined): Record<Id, StoryVariableValue> {
  if (!definitions?.length) return {};
  return Object.fromEntries(definitions.map((d) => [d.id, clampVariable(d, d.initial)]));
}

export function getStoryVariable(state: Pick<Consequences, "variables">, definition: StoryVariableDefinition): StoryVariableValue {
  const raw = state.variables?.[definition.id];
  return clampVariable(definition, raw === undefined ? definition.initial : raw);
}

/** Applique une valeur ou une variation. Une variable inconnue est ignorée. */
export function updateStoryVariable(
  variables: Record<Id, StoryVariableValue> | undefined,
  definitions: readonly StoryVariableDefinition[] | undefined,
  id: Id,
  change: { delta?: number; value?: StoryVariableValue },
): Record<Id, StoryVariableValue> {
  const current = variables ?? {};
  const definition = findVariable(definitions, id);
  if (!definition) return current;
  if (definition.kind === "number") {
    const start = change.value !== undefined ? change.value : getStoryVariable({ variables: current }, definition);
    const numeric = typeof start === "number" ? start : Number(getStoryVariable({ variables: current }, definition));
    return { ...current, [id]: clampVariable(definition, numeric + (change.delta ?? 0)) };
  }
  if (change.value === undefined) return current;
  return { ...current, [id]: clampVariable(definition, change.value) };
}

/**
 * Lit une variable d'histoire, une statistique du joueur, ou une relation
 * si `characterId` est fourni. Les seuils restent dans la condition, jamais ici.
 */
export function readVariable(
  state: Consequences,
  narrative: StoryNarrative,
  id: Id,
  characterId?: Id,
): StoryVariableValue | undefined {
  if (characterId) {
    const definition = resolveRelationshipStat(narrative.relationshipStats, id);
    return definition ? getAffinity(state.relationships, characterId, id, narrative.relationshipStats) : undefined;
  }
  const custom = findVariable(narrative.variables, id);
  if (custom) return getStoryVariable(state, custom);
  const stat = findStat(narrative.stats, id);
  return stat ? getStat(state.stats, stat) : undefined;
}

export function isOnStage(state: Pick<GameState, "stage">, characterId: Id): boolean {
  return state.stage?.characters.some((c) => c.characterId === characterId) ?? false;
}

export function hasEvent(state: Pick<Consequences, "events">, eventId: Id): boolean {
  return (state.events ?? []).includes(eventId);
}

export function knowsFact(
  state: Pick<Consequences, "knowledge">,
  characterId: Id,
  factId: Id,
  source?: KnowledgeSource,
): boolean {
  return (state.knowledge ?? []).some(
    (k) => k.characterId === characterId && k.factId === factId && (source === undefined || k.source === source),
  );
}

export function withEvent(events: Id[] | undefined, eventId: Id): Id[] {
  const current = events ?? [];
  return current.includes(eventId) ? current : [...current, eventId];
}

export function withKnowledge(knowledge: KnowledgeRecord[] | undefined, record: KnowledgeRecord): KnowledgeRecord[] {
  const current = knowledge ?? [];
  if (current.some((k) => k.characterId === record.characterId && k.factId === record.factId)) return current;
  return [...current, record];
}
