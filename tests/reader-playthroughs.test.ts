import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createLocalPlaythroughRepository } from "@/data/playthroughs/local-repository";
import {
  libraryProgressFrom,
  openReaderPlaythrough,
  progressFromPlaythrough,
  startReaderPlaythrough,
  visibleJournalVariables,
} from "@/data/playthroughs/reader";
import { keepPresentation } from "@/data/playthroughs/state";
import { createLocalProgressRepository } from "@/data/progress/local-repository";
import { reflectActivePlaythrough } from "@/data/playthroughs";
import { makeNarrative, memoryStorage, NOW } from "./fixtures";

const alpha = makeNarrative("alpha");

function harness() {
  const storage = memoryStorage();
  return {
    playthroughs: createLocalPlaythroughRepository(storage, (id) => (id === "alpha" ? alpha : null), () => NOW),
    progress: createLocalProgressRepository(storage, () => NOW),
  };
}

async function untilChoice(playthroughs: ReturnType<typeof harness>["playthroughs"], playerId: string, playthroughId: string) {
  for (let i = 0; i < 20; i++) {
    const result = await playthroughs.advance(playerId, playthroughId);
    if (!result.ok) return result.playthrough;
  }
  throw new Error("pas de nœud de choix");
}

describe("lecteur : parties", () => {
  test("une nouvelle partie est créée et reflétée dans la bibliothèque", async () => {
    const { playthroughs, progress } = harness();
    const opened = await openReaderPlaythrough({
      narrative: alpha,
      playerId: "guest",
      playthroughs,
      saved: null,
      hasPlayable: false,
      now: NOW,
    });
    assert.equal(opened.kind, "ready");
    if (opened.kind !== "ready") return;
    assert.ok(opened.playthrough);
    assert.equal(opened.playthrough.status, "active");
    assert.equal(opened.progress.checkpoint?.nodeId, "intro");
    await reflectActivePlaythrough(progress, "guest", opened.playthrough);
    const saved = await progress.load("guest", "alpha");
    assert.equal(saved?.progress.currentSceneId, opened.progress.currentSceneId);
  });

  test("recommencer archive l'ancienne partie et en ouvre une nouvelle", async () => {
    const { playthroughs, progress } = harness();
    const first = await playthroughs.create("p1", "alpha");
    assert.ok(first.ok);
    if (!first.ok) return;
    await untilChoice(playthroughs, "p1", first.playthrough.id);
    const helped = await playthroughs.applyChoice("p1", first.playthrough.id, "leave");
    assert.ok(helped.ok);
    if (!helped.ok) return;
    await reflectActivePlaythrough(progress, "p1", helped.playthrough);

    const restarted = await playthroughs.create("p1", "alpha", { playerName: "Naomie" });
    assert.ok(restarted.ok);
    if (!restarted.ok) return;
    await reflectActivePlaythrough(progress, "p1", restarted.playthrough);

    const archived = await playthroughs.load("p1", first.playthrough.id);
    const active = await playthroughs.active("p1", "alpha");
    const listed = await playthroughs.list("p1", "alpha");
    assert.equal(archived?.status, "archived");
    assert.equal(archived?.state.endingId, "early");
    assert.equal(active?.id, restarted.playthrough.id);
    assert.equal(active?.state.playerName, "Naomie");
    assert.equal(active?.state.relationships.ana.trust, 5);
    assert.equal(listed.length, 2);
    const library = await progress.load("p1", "alpha");
    assert.deepEqual(library?.progress.endingsReached, ["early"]);
    assert.equal(libraryProgressFrom(restarted.playthrough, library?.progress).endingsReached.includes("early"), true);
  });

  test("la reprise reprend la partie active sans mélanger une partie archivée", async () => {
    const { playthroughs, progress } = harness();
    const first = await playthroughs.create("p1", "alpha");
    assert.ok(first.ok);
    if (!first.ok) return;
    await untilChoice(playthroughs, "p1", first.playthrough.id);
    await playthroughs.applyChoice("p1", first.playthrough.id, "help");
    const second = await playthroughs.create("p1", "alpha");
    assert.ok(second.ok);
    if (!second.ok) return;
    await reflectActivePlaythrough(progress, "p1", second.playthrough);
    const saved = await progress.load("p1", "alpha");

    const opened = await openReaderPlaythrough({
      narrative: alpha,
      playerId: "p1",
      playthroughs,
      saved,
      hasPlayable: false,
      now: NOW,
    });
    assert.equal(opened.kind, "ready");
    if (opened.kind !== "ready") return;
    assert.equal(opened.playthrough?.id, second.playthrough.id);
    assert.equal(opened.progress.checkpoint?.relationships.ana.trust, 5);
    assert.equal(opened.playthrough?.state.nodeId, "intro");
    const archived = await playthroughs.load("p1", first.playthrough.id);
    assert.equal(archived?.state.relationships.ana.trust, 15);
  });

  test("une sauvegarde sans partie se reprend sans la remplacer", async () => {
    const { playthroughs, progress } = harness();
    const created = await playthroughs.create("p1", "alpha");
    assert.ok(created.ok);
    if (!created.ok) return;
    await untilChoice(playthroughs, "p1", created.playthrough.id);
    await playthroughs.applyChoice("p1", created.playthrough.id, "help");
    await reflectActivePlaythrough(progress, "p1", (await playthroughs.active("p1", "alpha"))!);
    const saved = await progress.load("p1", "alpha");
    assert.ok(saved);

    const empty = createLocalPlaythroughRepository(memoryStorage(), (id) => (id === "alpha" ? alpha : null), () => NOW);
    const opened = await openReaderPlaythrough({
      narrative: alpha,
      playerId: "p1",
      playthroughs: empty,
      saved,
      hasPlayable: false,
      now: NOW,
    });
    assert.equal(opened.kind, "ready");
    if (opened.kind !== "ready") return;
    assert.equal(opened.playthrough, null);
    assert.equal(opened.progress.checkpoint?.nodeId, saved.progress.checkpoint?.nodeId);
    assert.equal(opened.progress.checkpoint?.relationships.ana.trust, 15);
  });

  test("un chapitre demandé n'avance que s'il est le suivant", async () => {
    const { playthroughs, progress } = harness();
    const created = await playthroughs.create("p1", "alpha");
    assert.ok(created.ok);
    if (!created.ok) return;
    await untilChoice(playthroughs, "p1", created.playthrough.id);
    const helped = await playthroughs.applyChoice("p1", created.playthrough.id, "help");
    assert.ok(helped.ok);
    if (!helped.ok) return;
    await reflectActivePlaythrough(progress, "p1", helped.playthrough);
    const saved = await progress.load("p1", "alpha");

    const replay = await openReaderPlaythrough({
      narrative: alpha,
      playerId: "p1",
      playthroughs,
      saved,
      requestedChapterId: "alpha-1",
      hasPlayable: false,
      now: NOW,
    });
    assert.equal(replay.kind, "ready");
    if (replay.kind !== "ready") return;
    assert.equal(replay.playthrough?.state.chapterId, "alpha-1");

    const next = await openReaderPlaythrough({
      narrative: alpha,
      playerId: "p1",
      playthroughs,
      saved,
      requestedChapterId: "alpha-2",
      hasPlayable: false,
      now: NOW,
    });
    assert.equal(next.kind, "ready");
    if (next.kind !== "ready") return;
    assert.equal(next.playthrough?.state.chapterId, "alpha-2");
  });

  test("la présentation (nom, tenue) survit à une partie sans ces champs", () => {
    const { playthroughs } = harness();
    return playthroughs.create("p1", "alpha").then((created) => {
      assert.ok(created.ok);
      if (!created.ok) return;
      const previous = {
        ...created.playthrough.state,
        playerName: "Léa",
        outfits: { hero: { bodyId: "a3", outfit: {} } },
        lookChosenFor: "start",
      };
      const kept = keepPresentation(created.playthrough.state, previous);
      assert.equal(kept.playerName, "Léa");
      assert.equal(kept.outfits?.hero.bodyId, "a3");
      assert.equal(kept.lookChosenFor, "start");
    });
  });

  test("le journal n'expose ni variables masquées ni faits", async () => {
    const narrative = {
      ...alpha,
      variables: [
        { id: "mood", label: "Humeur", kind: "text" as const, initial: "calme" },
        { id: "secret", label: "Secret", kind: "boolean" as const, initial: false, hidden: true },
      ],
      facts: [{ id: "debt", label: "La dette" }],
    };
    const { playthroughs } = harness();
    const created = await playthroughs.create("p1", "alpha");
    assert.ok(created.ok);
    if (!created.ok) return;
    const state = {
      ...created.playthrough.state,
      variables: { mood: "calme", secret: true },
      knowledge: [{ characterId: "ana", factId: "debt", source: "told" as const }],
      events: ["hidden-letter"],
    };
    const visible = visibleJournalVariables(narrative, state);
    assert.deepEqual(visible.map((v) => v.id), ["mood"]);
    assert.equal(visible.some((v) => v.id === "secret"), false);
    assert.equal(JSON.stringify(visible).includes("debt"), false);
    assert.equal(JSON.stringify(visible).includes("hidden-letter"), false);
    const projected = progressFromPlaythrough({ ...created.playthrough, state, knowledge: state.knowledge }, null);
    assert.ok(projected.checkpoint);
    assert.equal(visibleJournalVariables(narrative, projected.checkpoint).every((v) => !narrative.variables?.find((d) => d.id === v.id)?.hidden), true);
  });

  test("une présentation de départ conserve le nom choisi", async () => {
    const { playthroughs, progress } = harness();
    const started = await startReaderPlaythrough(playthroughs, "guest", alpha, { playerName: "Sasha" }, null);
    assert.equal(started.kind, "ready");
    if (started.kind !== "ready") return;
    assert.equal(started.progress.checkpoint?.playerName, "Sasha");
    await reflectActivePlaythrough(progress, "guest", started.playthrough!);
    const saved = await progress.load("guest", "alpha");
    assert.equal(saved?.progress.checkpoint?.playerName, "Sasha");
  });
});
