import type { Id } from "@/domain/common";
import { firstMatchingVariant } from "@/engine/choices";
import { interpolateText } from "@/engine/narrative/presentation";
import type { DialogueKind, DialogueNode, GameState, Stage, StoryNarrative } from "@/engine/narrative/types";

export interface DialogueLine {
  kind: DialogueKind;
  speakerId: Id | null;
  speakerName: string | null;
  text: string;
}

/** Prépare une réplique pour l'affichage, indépendamment de l'interface. */
export function resolveLine(
  node: DialogueNode,
  cast: readonly { id: Id; name: string }[],
  playerName?: string,
  context?: { state: GameState; narrative: StoryNarrative },
): DialogueLine {
  const variant = context ? firstMatchingVariant(node.variants, context.state, context.narrative) : undefined;
  const kind = variant?.kind ?? node.kind;
  const speakerId = variant?.speakerId !== undefined ? variant.speakerId : node.speakerId;
  const raw = variant?.text ?? node.text;
  const speaker = kind === "narration" ? undefined : cast.find((c) => c.id === speakerId);
  const name = playerName?.trim();
  return {
    kind,
    speakerId: speaker?.id ?? null,
    speakerName: speaker ? (name && speaker.name ? interpolateText(speaker.name, name) : speaker.name) : null,
    text: name ? interpolateText(raw, name) : raw,
  };
}

/** Indique si un personnage sur scène doit être mis en avant. */
export function isSpeaking(stage: Stage, characterId: Id, speakerId: Id | null): boolean {
  if (!speakerId || !stage.characters.some((c) => c.characterId === speakerId)) return true;
  return characterId === speakerId;
}
