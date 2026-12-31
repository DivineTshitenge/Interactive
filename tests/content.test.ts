import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { describe, test } from "node:test";
import { repositories } from "@/data";
import { listChoices } from "@/engine/choices";
import { getCurrentNode } from "@/engine/narrative/engine";
import type { StoryNarrative } from "@/engine/narrative/types";
import { validateNarrative } from "@/engine/narrative/validate";
import { advanceProgress, chooseInProgress, continueToNextChapter, startStory, type StoryProgress } from "@/engine/progression";
import { NOW } from "./fixtures";

/** Parcourt tous les enchaînements de choix possibles. */
function explore(n: StoryNarrative) {
  const endings = new Set<string>();
  const scenes = new Set<string>();
  const walk = (p: StoryProgress, depth = 0) => {
    assert.ok(depth < 500, "parcours trop long");
    const state = p.checkpoint!;
    state.visitedScenes.forEach((s) => scenes.add(s));
    if (state.status === "story_end") return void endings.add(state.endingId!);
    if (state.status === "chapter_end") {
      const next = continueToNextChapter(n, p, NOW);
      assert.notEqual(next, p, `${n.storyId} : le dernier chapitre s'arrête sans fin`);
      return walk(next, depth + 1);
    }
    const node = getCurrentNode(n, state)!;
    if (node.type === "dialogue") return walk(advanceProgress(n, p, NOW), depth + 1);
    assert.equal(node.type, "choice");
    const options = listChoices(node, state, n).filter((c) => c.availability === "available");
    assert.ok(options.length > 0, `${n.storyId}/${node.id} : impasse`);
    for (const { choice } of options) walk(chooseInProgress(n, p, choice.id, NOW), depth + 1);
  };
  walk(startStory(n, NOW));
  return { endings, scenes };
}

describe("contenu de démonstration", async () => {
  const summaries = await repositories.stories.listStories();
  const stories = await Promise.all(summaries.map(async (s) => (await repositories.stories.getStoryBySlug(s.slug))!));

  test("chaque fichier de scénario est enregistré", async () => {
    const files = readdirSync("src/data/local/seed/narratives").filter((f) => f.endsWith(".json"));
    for (const file of files) assert.ok(await repositories.stories.getNarrative(file.replace(".json", "")), file);
  });

  for (const story of stories) {
    const narrative = await repositories.stories.getNarrative(story.id);
    const available = story.chapters.filter((c) => c.isAvailable).map((c) => c.id);
    if (!narrative) {
      test(`${story.id} : aucun chapitre annoncé sans scénario`, () => assert.deepEqual(available, []));
      continue;
    }

    test(`${story.id} : scénario cohérent avec le catalogue`, () => {
      assert.deepEqual(validateNarrative(narrative, story.characters.map((c) => c.id)), []);
      assert.deepEqual(narrative.chapters.map((c) => c.chapterId), available);
      assert.deepEqual(available, story.chapters.slice(0, available.length).map((c) => c.id));
      for (const scene of narrative.chapters.flatMap((c) => Object.values(c.scenes))) {
        for (const stage of [scene.stage, ...Object.values(scene.nodes).map((n) => n.stage)]) {
          if (stage) assert.ok(existsSync(`public/assets/${stage.background}`), stage.background);
        }
      }
    });

    test(`${story.id} : toutes les fins et scènes sont atteignables`, () => {
      const { endings, scenes } = explore(narrative);
      assert.deepEqual([...endings].sort(), narrative.endings.map((e) => e.id).sort());
      assert.deepEqual([...scenes].sort(), narrative.chapters.flatMap((c) => Object.keys(c.scenes)).sort());
    });
  }
});
