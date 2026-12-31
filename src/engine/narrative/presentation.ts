import type { Id } from "@/domain/common";
import { firstMatchingVariant } from "@/engine/choices";
import type { CharacterAppearance } from "@/engine/wardrobe/types";
import type { AudioCue, Consequences, GameState, MusicMode, PlayerSetup, Scene, SceneOutfit, Stage, StageCharacter, StoryNarrative } from "./types";

/** Remplace `{player_name}` sans toucher au reste du texte. */
export function interpolateText(text: string, playerName: string): string {
  return text.replaceAll("{player_name}", playerName);
}

/** Première variante applicable, sinon les champs de repli. Les variantes ne sont pas recopiées. */
export function resolveStageCharacter(character: StageCharacter, state: GameState, narrative: StoryNarrative): StageCharacter {
  const match = firstMatchingVariant(character.variants, state, narrative);
  const resolved: StageCharacter = { ...character };
  delete resolved.variants;
  if (!match) return resolved;
  return {
    ...resolved,
    ...(match.expression !== undefined ? { expression: match.expression } : {}),
    ...(match.pose !== undefined ? { pose: match.pose } : {}),
    ...(match.animation !== undefined ? { animation: match.animation } : {}),
    ...(match.animationMs !== undefined ? { animationMs: match.animationMs } : {}),
    ...(match.illustration !== undefined ? { illustration: match.illustration } : {}),
  };
}

export function resolveStage(stage: Stage, state: GameState, narrative: StoryNarrative): Stage {
  const match = firstMatchingVariant(stage.variants, state, narrative);
  return {
    background: match?.background ?? stage.background,
    characters: stage.characters.map((character) => resolveStageCharacter(character, state, narrative)),
  };
}

export function playableCharacterId(characters: readonly { id: Id; isPlayable?: boolean }[]): Id | null {
  return characters.find((c) => c.isPlayable)?.id ?? characters[0]?.id ?? null;
}

/** Nom affiché : celui choisi par le joueur, sinon le nom proposé, sinon le personnage. */
export function resolvePlayerName(state: Pick<Consequences, "playerName">, narrative: StoryNarrative, fallback: string): string {
  const chosen = state.playerName?.trim();
  if (chosen) return chosen;
  const proposed = narrative.playerSetup?.defaultPlayerName?.trim();
  return proposed || fallback;
}

export function cleanPlayerName(value: string): string {
  return value.replace(/\s+/g, " ").trim().slice(0, 40);
}

/** Une nouvelle partie demande une présentation si un personnage est incarné. */
export function needsPlayerSetup(narrative: StoryNarrative, hasPlayable: boolean): boolean {
  if (!hasPlayable) return false;
  const setup = narrative.playerSetup;
  if (!setup) return true;
  return setup.renamePlayer !== false || (setup.outfitMode !== undefined && setup.outfitMode !== "none");
}

export function outfitStepEnabled(setup: PlayerSetup | undefined): boolean {
  return setup?.outfitMode === "presets" || setup?.outfitMode === "compose";
}

/**
 * Priorité d'affichage : tenue de référence ou imposée de la scène,
 * puis tenue en cours, puis tenue par défaut du personnage.
 */
export function displayAppearance(
  characterId: Id,
  fallback: CharacterAppearance | undefined,
  state: Pick<Consequences, "outfits">,
  scene: Scene | undefined,
): CharacterAppearance | undefined {
  const cue = scene?.outfits?.[characterId];
  if (cue && (cue.mode === "forced" || cue.mode === "reference") && cue.appearance) return cue.appearance;
  return state.outfits?.[characterId] ?? fallback;
}

export function displaySprite(characterId: Id, scene: Scene | undefined): string | undefined {
  const cue = scene?.outfits?.[characterId];
  if (cue && (cue.mode === "forced" || cue.mode === "reference") && cue.sprite) return cue.sprite;
  return undefined;
}

/** Applique les tenues imposées à l'entrée d'une scène. Les tenues de référence et le choix du joueur ne sont pas enregistrés ici. */
export function applySceneOutfits<T extends Consequences>(state: T, scene: Scene): T {
  if (!scene.outfits) return state;
  let outfits = state.outfits;
  for (const [characterId, cue] of Object.entries(scene.outfits) as [Id, SceneOutfit][]) {
    if (cue.mode !== "forced" || !cue.appearance) continue;
    outfits = { ...outfits, [characterId]: cue.appearance };
  }
  return outfits === state.outfits ? state : { ...state, outfits };
}

/** Vrai si la scène demande au joueur de choisir le look du personnage principal. */
export function needsLookChoice(scene: Scene | undefined, characterId: Id | null | undefined, state: Pick<GameState, "sceneId" | "lookChosenFor" | "status">): boolean {
  if (!scene || !characterId || state.status !== "playing") return false;
  return scene.outfits?.[characterId]?.mode === "choose" && state.lookChosenFor !== state.sceneId;
}

/** Enregistre le look choisi par le joueur pour la scène en cours. */
export function confirmLookChoice(state: GameState, characterId: Id, appearance: CharacterAppearance): GameState {
  return {
    ...state,
    lookChosenFor: state.sceneId,
    outfits: { ...state.outfits, [characterId]: appearance },
  };
}

export interface ResolvedAudio {
  asset: string | null;
  volume: number;
  mode: MusicMode;
  fadeInMs: number;
  fadeOutMs: number;
  startMs: number;
  stopMs: number | null;
}

const clampVolume = (v: number | undefined, fallback: number) => Math.min(1, Math.max(0, v ?? fallback));

/** Résout une piste. `continue` reprend la piste précédente si la scène n'en fournit pas. */
export function resolveAudioCue(cue: AudioCue | undefined, previous: ResolvedAudio | null, legacy?: string): ResolvedAudio {
  const mode = cue?.mode ?? (cue?.asset || legacy ? "replace" : previous?.asset ? "continue" : "stop");
  if (mode === "stop") return { asset: null, volume: 0, mode, fadeInMs: cue?.fadeInMs ?? 0, fadeOutMs: cue?.fadeOutMs ?? 400, startMs: 0, stopMs: null };
  if (mode === "continue" && !cue?.asset) {
    return previous ?? { asset: legacy ?? null, volume: 0.5, mode: "continue", fadeInMs: 0, fadeOutMs: 400, startMs: 0, stopMs: null };
  }
  const asset = cue?.asset || legacy || (mode === "continue" ? previous?.asset ?? null : null);
  return {
    asset: asset ?? null,
    volume: clampVolume(cue?.volume, 0.55),
    mode,
    fadeInMs: cue?.fadeInMs ?? (mode === "crossfade" ? 800 : 0),
    fadeOutMs: cue?.fadeOutMs ?? (mode === "crossfade" ? 800 : 300),
    startMs: Math.max(0, cue?.startMs ?? 0),
    stopMs: cue?.stopMs && cue.stopMs > 0 ? cue.stopMs : null,
  };
}

export function sceneMusic(scene: Scene, previous: ResolvedAudio | null): ResolvedAudio {
  if (scene.soundtrack?.music) return resolveAudioCue(scene.soundtrack.music, previous);
  if (scene.audio) return resolveAudioCue({ asset: scene.audio, mode: "replace", volume: 0.5 }, previous, scene.audio);
  return resolveAudioCue({ mode: previous?.asset ? "continue" : "stop" }, previous);
}

export function sceneAmbience(scene: Scene, previous: ResolvedAudio | null): ResolvedAudio {
  return resolveAudioCue(scene.soundtrack?.ambience, previous);
}
