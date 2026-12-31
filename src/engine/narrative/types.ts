import type { AssetKey, Id } from "@/domain/common";
import type { Price } from "@/engine/economy/types";
import type { Relationships } from "@/engine/relationships";
import type { StatDefinition, StatValues } from "@/engine/stats";
import type { CharacterAppearance } from "@/engine/wardrobe/types";

/**
 * Format narratif d'une histoire. Entièrement sérialisable en JSON :
 * il peut être stocké tel quel dans une colonne `jsonb` ou normalisé en tables.
 *
 * Histoire → chapitres → scènes → nœuds (dialogues, choix, embranchements, fins).
 */

export type StagePosition = "left" | "center" | "right";

/** Animations de niveau 1, applicables à une illustration fixe. */
export type CharacterAnimation = "none" | "breathe" | "talk" | "enter" | "exit" | "surprise" | "joy" | "sad" | "angry";

export interface StageCharacter {
  characterId: Id;
  position: StagePosition;
  expression?: string;
  pose?: string;
  animation?: CharacterAnimation;
  /** Durée de l'animation, en millisecondes. */
  animationMs?: number;
  /** Illustration de repli du personnage, distincte des calques. */
  illustration?: AssetKey;
  /** Première variante dont les conditions passent ; sinon expression, animation et illustration de repli. */
  variants?: StageCharacterVariant[];
}

export type Ambiance = "warm" | "night" | "tense" | "dreamy" | "melancholy";

export interface Stage {
  /** Vide : le décor par défaut de l'histoire est utilisé. */
  background: AssetKey;
  characters: StageCharacter[];
  /** Première variante dont les conditions passent ; sinon `background`. */
  variants?: StageVariant[];
}

/**
 * Destination d'un lien : un nœud de la scène courante,
 * une autre scène du chapitre ou une fin de l'histoire.
 */
export type Target = Id | { sceneId: Id; nodeId?: Id } | { endingId: Id };

export type KnowledgeSource = "witnessed" | "told" | "present";

export type StoryVariableKind = "number" | "boolean" | "text";

export type StoryVariableValue = number | boolean | string;

/** Variable d'histoire typée. Les bornes ne s'appliquent qu'aux nombres. */
export interface StoryVariableDefinition {
  id: Id;
  label: string;
  kind: StoryVariableKind;
  initial: StoryVariableValue;
  min?: number;
  max?: number;
  /** Masquée dans le journal du joueur. */
  hidden?: boolean;
}

export interface NamedStoryEntry {
  id: Id;
  label: string;
}

export type StoryEventDefinition = NamedStoryEntry;
export type StoryFactDefinition = NamedStoryEntry;

export interface KnowledgeRecord {
  characterId: Id;
  factId: Id;
  source: KnowledgeSource;
}

/** Première entrée dont les conditions passent. */
export interface DialogueVariant {
  conditions: Condition[];
  text: string;
  kind?: DialogueKind;
  speakerId?: Id | null;
}

export interface StageCharacterVariant {
  conditions: Condition[];
  expression?: string;
  pose?: string;
  animation?: CharacterAnimation;
  animationMs?: number;
  illustration?: AssetKey;
}

export interface StageVariant {
  conditions: Condition[];
  background?: AssetKey;
}

export type Condition =
  | { type: "flag"; flag: string; equals: boolean }
  | { type: "relationship"; characterId: Id; stat?: Id; min?: number; max?: number }
  | { type: "stat"; stat: Id; min?: number; max?: number }
  | { type: "scene_unlocked"; sceneId: Id; equals?: boolean }
  | { type: "scene_visited"; sceneId: Id; equals?: boolean }
  | { type: "path_closed"; pathId: Id; equals?: boolean }
  | { type: "choice_made"; chapterId?: Id; nodeId: Id; choiceId: Id; equals?: boolean }
  | { type: "variable"; variable: Id; characterId?: Id; min?: number; max?: number; equals?: StoryVariableValue }
  | { type: "event_occurred"; eventId: Id; equals?: boolean }
  | { type: "knows"; characterId: Id; factId: Id; source?: KnowledgeSource; equals?: boolean }
  | { type: "any"; conditions: Condition[] }
  | { type: "not"; condition: Condition };

export type Effect =
  | { type: "set_flag"; flag: string; value: boolean }
  | { type: "relationship"; characterId: Id; stat?: Id; delta: number }
  | { type: "stat"; stat: Id; delta?: number; value?: number }
  | { type: "unlock_scene"; sceneId: Id }
  | { type: "close_path"; pathId: Id }
  | { type: "trigger_ending"; endingId: Id }
  | { type: "set_variable"; variable: Id; value?: StoryVariableValue; delta?: number }
  | { type: "record_event"; eventId: Id }
  | { type: "grant_knowledge"; factId: Id; characterId: Id; source: KnowledgeSource };

export interface Choice {
  id: Id;
  label: string;
  next: Target;
  conditions?: Condition[];
  effects?: Effect[];
  /** Possibilité à laquelle ce choix appartient. Elle peut être fermée par `close_path`. */
  pathId?: Id;
  /** Masque le choix tant qu'il est indisponible, au lieu de l'afficher verrouillé. */
  hiddenWhenLocked?: boolean;
  /** Indication affichée lorsque le choix est verrouillé. */
  lockedHint?: string;
  /** Coût éventuel d'un choix premium (non pris en charge dans cette phase). */
  cost?: Price;
  /** Repère discret côté lecteur, sans exposer les conséquences. */
  important?: boolean;
}

export type DialogueKind = "speech" | "narration" | "thought";

interface BaseNode {
  id: Id;
  /** Absent : le décor et les personnages précédents sont conservés. */
  stage?: Stage;
}

export interface DialogueNode extends BaseNode {
  type: "dialogue";
  kind: DialogueKind;
  speakerId: Id | null;
  text: string;
  next: Target;
  effects?: Effect[];
  /** Première variante dont les conditions passent ; sinon `text`, `kind` et `speakerId`. */
  variants?: DialogueVariant[];
}

export interface ChoiceNode extends BaseNode {
  type: "choice";
  prompt: string;
  choices: Choice[];
  /** Issue de secours si aucun choix n'est disponible. */
  fallback?: Target;
}

/** Embranchement automatique selon l'état de la partie. */
export interface BranchNode extends BaseNode {
  type: "branch";
  branches: { id?: Id; conditions: Condition[]; effects?: Effect[]; next: Target }[];
  fallback: Target;
}

/** Fin de chapitre, ou fin de l'histoire si `endingId` est renseigné. */
export interface EndNode extends BaseNode {
  type: "end";
  title?: string;
  text?: string;
  endingId?: Id;
  effects?: Effect[];
}

export type StoryNode = DialogueNode | ChoiceNode | BranchNode | EndNode;

export interface Scene {
  /** Identifiant unique dans toute l'histoire. */
  id: Id;
  title: string;
  startNodeId: Id;
  /** Décor et personnages à l'entrée de la scène. */
  stage?: Stage;
  /** Inaccessible tant qu'un effet `unlock_scene` ne l'a pas ouverte. */
  locked?: boolean;
  pathId?: Id;
  /** Scène de repli si celle-ci est inaccessible. */
  fallbackSceneId?: Id;
  /** Effets appliqués à chaque entrée dans la scène. */
  effects?: Effect[];
  nodes: Record<Id, StoryNode>;
  /** Ordre d'affichage des nœuds dans l'éditeur. */
  nodeOrder?: Id[];
  /** Lieu de la scène, affiché au joueur. */
  location?: string;
  /** Description du décor. */
  setting?: string;
  ambiance?: Ambiance;
  /** Fond sonore joué en boucle. Conservé pour les histoires déjà créées. */
  audio?: AssetKey;
  /** Moment de la journée, affiché pendant l'introduction. */
  timeOfDay?: TimeOfDay;
  /** Présentation du lieu avant les dialogues. */
  intro?: SceneIntro;
  /** Passage depuis la scène précédente. */
  transition?: SceneTransition;
  /** Musique, ambiance et effets. Absent : `audio` est utilisé comme avant. */
  soundtrack?: SceneSoundtrack;
  /** Tenues de cette scène, par personnage. */
  outfits?: Record<Id, SceneOutfit>;
}

export type TimeOfDay = "dawn" | "day" | "dusk" | "night";

export type CameraMove = "none" | "zoom-in" | "zoom-out" | "pan-left" | "pan-right" | "pan-up" | "pan-down" | "parallax";

export interface SceneIntro {
  kind: "image" | "video";
  asset: AssetKey;
  camera?: CameraMove;
  fade?: "none" | "in" | "out" | "both";
  showPlace?: boolean;
  showTime?: boolean;
  durationMs?: number;
}

export interface SceneTransition {
  kind: "cut" | "fade" | "crossfade";
  durationMs?: number;
}

export type MusicMode = "continue" | "replace" | "stop" | "crossfade";

export interface AudioCue {
  asset?: AssetKey;
  /** Volume de 0 à 1. */
  volume?: number;
  mode?: MusicMode;
  fadeInMs?: number;
  fadeOutMs?: number;
  /** Début de lecture dans le fichier, en millisecondes. */
  startMs?: number;
  /** Arrêt, en millisecondes depuis le début de la scène. */
  stopMs?: number;
}

export interface SfxCue {
  id: Id;
  asset: AssetKey;
  volume?: number;
  /** Moment du déclenchement. */
  at: "scene" | "dialogue" | "choice";
  nodeId?: Id;
  delayMs?: number;
}

export interface SceneSoundtrack {
  music?: AudioCue;
  ambience?: AudioCue;
  sfx?: SfxCue[];
}

/**
 * `forced` remplace la tenue et empêche de continuer avec l'ancienne.
 * `reference` ne change que l'affichage de cette scène.
 * `choose` ouvre le dressing pour que le joueur choisisse un look.
 * `free` laisse la tenue choisie par le joueur, ou la tenue par défaut.
 */
export interface SceneOutfit {
  mode: "free" | "forced" | "reference" | "choose";
  appearance?: CharacterAppearance;
  /** Illustration complète, pour un personnage qui n'est pas composé de calques. */
  sprite?: AssetKey;
  transitionMs?: number;
}

export interface ChapterScript {
  chapterId: Id;
  storyId: Id;
  startSceneId: Id;
  scenes: Record<Id, Scene>;
  /** Ordre de lecture des scènes dans l'éditeur. Le moteur suit les liens. */
  sceneOrder?: Id[];
}

export type EndingKind = "good" | "neutral" | "bad" | "secret";

export interface Ending {
  id: Id;
  title: string;
  text: string;
  kind: EndingKind;
}

/** Contenu narratif complet et autonome d'une histoire. */
export interface StoryNarrative {
  storyId: Id;
  schemaVersion: 2;
  /** Statistiques du joueur (audace, réputation…). */
  stats: StatDefinition[];
  /** Statistiques suivies pour chaque personnage. */
  relationshipStats: StatDefinition[];
  initialRelationships?: Relationships;
  /** Variables d'histoire typées. Absentes des scénarios déjà publiés. */
  variables?: StoryVariableDefinition[];
  /** Événements nommés, notés par `record_event`. */
  events?: StoryEventDefinition[];
  /** Faits que les personnages peuvent apprendre. */
  facts?: StoryFactDefinition[];
  endings: Ending[];
  /** Chapitres jouables, dans l'ordre. */
  chapters: ChapterScript[];
  /** Personnalisation proposée au joueur au début d'une nouvelle partie. */
  playerSetup?: PlayerSetup;
}

export interface OutfitPreset {
  id: Id;
  name: string;
  appearance: CharacterAppearance;
}

export interface PlayerSetup {
  /** Le joueur peut remplacer le nom du personnage principal. */
  renamePlayer?: boolean;
  /** Nom proposé. À défaut, le nom du personnage jouable. */
  defaultPlayerName?: string;
  outfitMode?: "none" | "presets" | "compose";
  presets?: OutfitPreset[];
}

export interface ChoiceRecord {
  chapterId: Id;
  sceneId: Id;
  nodeId: Id;
  choiceId: Id;
}

/** Conséquences accumulées, conservées d'un chapitre à l'autre. */
export interface Consequences {
  flags: Record<string, boolean>;
  stats: StatValues;
  relationships: Relationships;
  unlockedScenes: Id[];
  visitedScenes: Id[];
  closedPaths: Id[];
  history: ChoiceRecord[];
  /** Nom choisi par le joueur pour le personnage principal. Distinct du nom du compte. */
  playerName?: string;
  /** Tenues en cours, par personnage. */
  outfits?: Record<Id, CharacterAppearance>;
  /** Valeurs des variables d'histoire. Absent des sauvegardes v1. */
  variables?: Record<Id, StoryVariableValue>;
  /** Événements survenus dans cette partie. Absent des sauvegardes v1. */
  events?: Id[];
  /** Souvenirs des personnages. Absent des sauvegardes v1. */
  knowledge?: KnowledgeRecord[];
}

export type PlayStatus = "playing" | "chapter_end" | "story_end";

/** État sérialisable d'une partie en cours. */
export interface GameState extends Consequences {
  storyId: Id;
  chapterId: Id;
  sceneId: Id;
  /** `null` lorsqu'une fin a été déclenchée directement. */
  nodeId: Id | null;
  stage: Stage | null;
  status: PlayStatus;
  endingId: Id | null;
  /** Scène pour laquelle le joueur a déjà choisi son look. */
  lookChosenFor?: Id;
}
