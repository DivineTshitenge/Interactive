import type { Id } from "@/domain/common";
import { interpolateText } from "@/engine/narrative/presentation";
import type { DialogueKind, DialogueNode, Stage } from "@/engine/narrative/types";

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
): DialogueLine {
  const speaker = node.kind === "narration" ? undefined : cast.find((c) => c.id === node.speakerId);
  const name = playerName?.trim();
  return {
    kind: node.kind,
    speakerId: speaker?.id ?? null,
    speakerName: speaker ? (name && speaker.name ? interpolateText(speaker.name, name) : speaker.name) : null,
    text: name ? interpolateText(node.text, name) : node.text,
  };
}

/** Indique si un personnage sur scène doit être mis en avant. */
export function isSpeaking(stage: Stage, characterId: Id, speakerId: Id | null): boolean {
  if (!speakerId || !stage.characters.some((c) => c.characterId === speakerId)) return true;
  return characterId === speakerId;
}
