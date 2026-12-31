import type { ChapterScript, Choice, Scene, StoryNarrative, StoryNode, Target } from "@/engine/narrative/types";
import type { KeyValueStorage } from "@/services/platform";

export const NOW = "2026-12-31T10:00:00.000Z";

export const say = (id: string, next: Target, extra: Partial<Extract<StoryNode, { type: "dialogue" }>> = {}): StoryNode => ({
  id, type: "dialogue", kind: "narration", speakerId: null, text: id, next, ...extra,
});
export const ask = (id: string, choices: Choice[], fallback?: Target): StoryNode => ({ id, type: "choice", prompt: id, choices, fallback });
export const end = (id: string, endingId?: string): StoryNode => ({ id, type: "end", title: id, endingId });
export const scene = (id: string, nodes: StoryNode[], extra: Partial<Scene> = {}): Scene => ({
  id, title: id, startNodeId: nodes[0].id, nodes: Object.fromEntries(nodes.map((n) => [n.id, n])), ...extra,
});
export const chapter = (storyId: string, chapterId: string, scenes: Scene[]): ChapterScript => ({
  storyId, chapterId, startSceneId: scenes[0].id, scenes: Object.fromEntries(scenes.map((s) => [s.id, s])),
});

/** Histoire de test couvrant chaque type de conséquence sur deux chapitres. */
export function makeNarrative(storyId = "alpha"): StoryNarrative {
  return {
    storyId,
    schemaVersion: 2,
    stats: [{ id: "courage", label: "Courage", min: 0, max: 10, initial: 2 }],
    relationshipStats: [
      { id: "affection", label: "Affection", min: -100, max: 100, initial: 0 },
      { id: "trust", label: "Confiance", min: -100, max: 100, initial: 0 },
      { id: "rivalry", label: "Rivalité", min: 0, max: 100, initial: 0 },
    ],
    initialRelationships: { ana: { trust: 5 } },
    endings: [
      { id: "good", title: "Bonne", text: "…", kind: "good" },
      { id: "bad", title: "Mauvaise", text: "…", kind: "bad" },
      { id: "secret", title: "Secrète", text: "…", kind: "secret" },
      { id: "early", title: "Précoce", text: "…", kind: "neutral" },
    ],
    chapters: [
      chapter(storyId, `${storyId}-1`, [
        scene("start", [
          say("intro", "c1"),
          ask("c1", [
            { id: "help", label: "Aider", next: { sceneId: "crossroad" }, effects: [
              { type: "relationship", characterId: "ana", stat: "trust", delta: 10 },
              { type: "relationship", characterId: "ana", stat: "affection", delta: 4 },
              { type: "stat", stat: "courage", delta: 3 },
              { type: "unlock_scene", sceneId: "vault" },
              { type: "set_flag", flag: "helped", value: true },
            ] },
            { id: "betray", label: "Trahir", next: "betrayed", effects: [
              { type: "relationship", characterId: "ana", stat: "trust", delta: -20 },
              { type: "relationship", characterId: "ana", stat: "rivalry", delta: 15 },
              { type: "close_path", pathId: "alliance" },
            ] },
            { id: "leave", label: "Partir", next: "betrayed", effects: [{ type: "trigger_ending", endingId: "early" }] },
          ]),
          say("betrayed", { sceneId: "crossroad" }),
        ], { stage: { background: "bg/start", characters: [] } }),
        scene("crossroad", [end("e1")], { stage: { background: "bg/crossroad", characters: [{ characterId: "ana", position: "left" }] } }),
      ]),
      chapter(storyId, `${storyId}-2`, [
        scene("gate", [
          { id: "b1", type: "branch", branches: [{ id: "friend", conditions: [{ type: "relationship", characterId: "ana", stat: "trust", min: 10 }], next: "warm" }], fallback: "cold" },
          say("warm", "c2"),
          say("cold", "c2"),
          ask("c2", [
            { id: "vault", label: "Coffre", next: { sceneId: "vault" }, hiddenWhenLocked: true },
            { id: "ally", label: "Alliance", next: "judge", pathId: "alliance" },
            { id: "brave", label: "Oser", next: { endingId: "good" }, conditions: [{ type: "stat", stat: "courage", min: 5 }] },
            { id: "alone", label: "Seul", next: { sceneId: "vault-auto" } },
          ]),
          { id: "judge", type: "branch", branches: [{ conditions: [{ type: "flag", flag: "helped", equals: true }], next: { endingId: "good" } }], fallback: { endingId: "bad" } },
        ]),
        scene("vault", [end("e2", "secret")], { locked: true }),
        scene("vault-auto", [say("auto", { sceneId: "cellar" })]),
        scene("cellar", [end("e3", "good")], { locked: true, fallbackSceneId: "pit" }),
        scene("pit", [end("e4", "bad")], { effects: [{ type: "stat", stat: "courage", value: 0 }] }),
      ]),
    ],
  };
}

export function memoryStorage(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get: (k) => data.get(k) ?? null,
    set: (k, v) => void data.set(k, v),
    remove: (k) => void data.delete(k),
    keys: (prefix) => [...data.keys()].filter((k) => k.startsWith(prefix)),
  };
}
