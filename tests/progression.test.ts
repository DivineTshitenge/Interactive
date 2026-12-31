import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createLocalProgressRepository } from "@/data/progress/local-repository";
import { createProgressStore } from "@/data/progress/store";
import { fromProgressRow, toProgressRow } from "@/data/progress/supabase-mapping";
import type { StoryNarrative } from "@/engine/narrative/types";
import {
  advanceProgress, chooseInProgress, computePlayerStats, continueToNextChapter, getChapterState,
  getCompletionRatio, getNextChapterId, openStory, replayChapter, startStory, type StoryProgress,
} from "@/engine/progression";
import { makeNarrative, memoryStorage, NOW } from "./fixtures";

const alpha = makeNarrative("alpha");
const beta = makeNarrative("beta");

function play(n: StoryNarrative, p: StoryProgress, ...choices: string[]) {
  for (const choice of choices) {
    while (p.checkpoint?.status === "playing" && advanceProgress(n, p, NOW) !== p) p = advanceProgress(n, p, NOW);
    p = continueToNextChapter(n, p, NOW);
    while (advanceProgress(n, p, NOW) !== p) p = advanceProgress(n, p, NOW);
    const next = chooseInProgress(n, p, choice, NOW);
    assert.notEqual(next, p, `choix impossible : ${choice}`);
    p = next;
  }
  while (advanceProgress(n, p, NOW) !== p) p = advanceProgress(n, p, NOW);
  return p;
}

describe("progression", () => {
  test("mémorise chapitre, scène, choix, relations, scènes débloquées et fins", () => {
    let p = play(alpha, startStory(alpha, NOW), "help");
    assert.equal(p.currentChapterId, "alpha-1");
    assert.equal(p.currentSceneId, "crossroad");
    assert.deepEqual(p.completedChapterIds, ["alpha-1"]);
    assert.equal(getNextChapterId(alpha, p), "alpha-2");

    p = play(alpha, p, "vault");
    assert.equal(p.currentChapterId, "alpha-2");
    assert.deepEqual(p.checkpoint?.history.map((h) => h.choiceId), ["help", "vault"]);
    assert.equal(p.checkpoint?.relationships.ana.trust, 15);
    assert.deepEqual(p.checkpoint?.unlockedScenes, ["vault"]);
    assert.deepEqual(p.endingsReached, ["secret"]);
    assert.equal(getCompletionRatio(p, 2), 1);
  });

  test("rejouer un chapitre restaure l'état d'entrée sans cumuler les effets", () => {
    let p = play(alpha, startStory(alpha, NOW), "help", "ally");
    p = replayChapter(alpha, p, "alpha-2", NOW);
    assert.equal(p.checkpoint?.nodeId, "warm");
    assert.equal(p.checkpoint?.history.length, 1);
    assert.deepEqual(p.completedChapterIds, ["alpha-1"]);

    p = play(alpha, replayChapter(alpha, p, "alpha-1", NOW), "help");
    assert.equal(p.checkpoint?.relationships.ana.trust, 15);
    assert.deepEqual(p.endingsReached, ["good"]);
  });

  test("recommencer l'histoire conserve les fins obtenues", () => {
    const p = play(alpha, startStory(alpha, NOW, play(alpha, startStory(alpha, NOW), "leave")), "betray", "alone");
    assert.deepEqual(p.endingsReached, ["early", "bad"]);
  });

  test("une fin précoce n'ouvre pas le chapitre suivant", () => {
    const ended = play(alpha, startStory(alpha, NOW), "leave");
    assert.equal(getNextChapterId(alpha, ended), null);
    const chapters = [1, 2].map((n) => ({ id: `alpha-${n}`, number: n, title: "", summary: "", durationMinutes: 1, isAvailable: true }));
    assert.equal(getChapterState(chapters, chapters[0], ended), "completed");
    assert.equal(getChapterState(chapters, chapters[1], ended), "locked");
    assert.equal(openStory(alpha, ended, NOW, "alpha-2"), ended);
  });

  test("l'ouverture reprend la sauvegarde et respecte le verrouillage des chapitres", () => {
    const saved = advanceProgress(alpha, startStory(alpha, NOW), NOW);
    assert.equal(openStory(alpha, saved, NOW), saved);
    assert.equal(openStory(alpha, saved, NOW, "alpha-2"), saved);
    const done = play(alpha, saved, "help");
    assert.equal(openStory(alpha, done, NOW, "alpha-2").currentChapterId, "alpha-2");

    const chapters = [1, 2].map((n) => ({ id: `alpha-${n}`, number: n, title: "", summary: "", durationMinutes: 1, isAvailable: true }));
    assert.equal(getChapterState(chapters, chapters[1], saved), "locked");
    assert.equal(getChapterState(chapters, chapters[1], done), "available");
  });

  test("une sauvegarde devenue incompatible redémarre l'histoire", () => {
    const saved = startStory(alpha, NOW);
    const stale = { ...saved, endingsReached: ["good", "disparue"], checkpoint: { ...saved.checkpoint!, nodeId: "supprime" } };
    const p = openStory(alpha, stale, NOW);
    assert.equal(p.checkpoint?.nodeId, "intro");
    assert.deepEqual(p.endingsReached, ["good"]);
  });
});

describe("indépendance des histoires", () => {
  test("deux histoires aux identifiants identiques progressent séparément", async () => {
    const repo = createLocalProgressRepository(memoryStorage(), () => NOW);
    await repo.save("p1", play(alpha, startStory(alpha, NOW), "help", "vault"));
    await repo.save("p1", play(beta, startStory(beta, NOW), "betray"));

    const a = (await repo.load("p1", "alpha"))!.progress;
    const b = (await repo.load("p1", "beta"))!.progress;
    assert.equal(a.checkpoint?.relationships.ana.trust, 15);
    assert.equal(b.checkpoint?.relationships.ana.trust, -15);
    assert.deepEqual(a.checkpoint?.closedPaths, []);
    assert.deepEqual(b.checkpoint?.unlockedScenes, []);
    assert.deepEqual(b.endingsReached, []);
    assert.deepEqual(computePlayerStats([a, b]), { storiesStarted: 2, chaptersCompleted: 3, choicesMade: 3 });

    await repo.remove("p1", "alpha");
    assert.deepEqual((await repo.list("p1")).map((r) => r.storyId), ["beta"]);
  });

  test("la progression d'une histoire est refusée par une autre", () => {
    assert.throws(() => advanceProgress(beta, startStory(alpha, NOW), NOW), /alpha/);
  });
});

describe("sauvegardes", () => {
  test("aller-retour fidèle et isolation entre joueurs", async () => {
    const repo = createLocalProgressRepository(memoryStorage(), () => NOW);
    const p = play(alpha, startStory(alpha, NOW), "help");
    assert.equal((await repo.save("p1", p, 0)).ok, true);
    assert.deepEqual((await repo.load("p1", "alpha"))?.progress, p);
    assert.equal(await repo.load("p2", "alpha"), null);
    assert.deepEqual(await repo.list("p2"), []);
  });

  test("une écriture fondée sur une révision périmée est refusée", async () => {
    const repo = createLocalProgressRepository(memoryStorage(), () => NOW);
    const p = startStory(alpha, NOW);
    await repo.save("p1", p, 0);
    await repo.save("p1", p, 1);
    const result = await repo.save("p1", p, 1);
    assert.equal(result.ok, false);
    assert.equal(!result.ok && result.reason, "conflict");
  });

  test("les données corrompues sont ignorées et l'échec d'écriture est signalé", async () => {
    const storage = memoryStorage();
    storage.set("is:save:p1:alpha", "{oups");
    storage.set("is:save:p1:beta", JSON.stringify({ formatVersion: 1, playerId: "p1", storyId: "beta", progress: {} }));
    const repo = createLocalProgressRepository(storage);
    assert.deepEqual(await repo.list("p1"), []);
    const readOnly = createLocalProgressRepository({ ...memoryStorage(), set: () => {} });
    assert.deepEqual(await readOnly.save("p1", startStory(alpha, NOW)), { ok: false, reason: "unavailable" });
  });

  test("le cache enchaîne les écritures rapprochées sans conflit", async () => {
    const store = createProgressStore(createLocalProgressRepository(memoryStorage()), "p1");
    await store.refresh();
    const p = startStory(alpha, NOW);
    const results = await Promise.all([store.save(p), store.save(advanceProgress(alpha, p, NOW))]);
    assert.ok(results.every((r) => r.ok));
    assert.equal(store.find("alpha")?.revision, 2);
  });

  test("correspondance avec la future table Supabase", async () => {
    const repo = createLocalProgressRepository(memoryStorage(), () => NOW);
    const result = await repo.save("p1", play(alpha, startStory(alpha, NOW), "help"));
    assert.ok(result.ok);
    const row = toProgressRow(result.record);
    assert.equal(row.current_scene_id, "crossroad");
    assert.deepEqual(row.unlocked_scenes, ["vault"]);
    assert.deepEqual(fromProgressRow(JSON.parse(JSON.stringify(row))), result.record);
  });
});
