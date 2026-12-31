import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createLocalPlaythroughRepository } from "@/data/playthroughs/local-repository";
import { playthroughToProgress, relationshipsOf } from "@/data/playthroughs/state";
import { createLocalProgressRepository } from "@/data/progress/local-repository";
import { reflectActivePlaythrough } from "@/data/playthroughs";
import { makeNarrative, memoryStorage, NOW } from "./fixtures";

const alpha = makeNarrative("alpha");
const beta = makeNarrative("beta");
const narratives = new Map([["alpha", alpha], ["beta", beta]]);

function repo(storage = memoryStorage()) {
  return {
    storage,
    playthroughs: createLocalPlaythroughRepository(storage, (id) => narratives.get(id) ?? null, () => NOW),
    progress: createLocalProgressRepository(storage, () => NOW),
  };
}

async function untilChoice(playthroughs: ReturnType<typeof repo>["playthroughs"], playerId: string, playthroughId: string) {
  for (let i = 0; i < 20; i++) {
    const result = await playthroughs.advance(playerId, playthroughId);
    if (!result.ok) return result.playthrough;
  }
  throw new Error("pas de nœud de choix");
}

describe("parties locales", () => {
  test("un visiteur joue en local avec le même modèle relationnel", async () => {
    const { playthroughs } = repo();
    const created = await playthroughs.create("guest", "alpha");
    assert.equal(created.ok, true);
    if (!created.ok) return;
    const atChoice = await untilChoice(playthroughs, "guest", created.playthrough.id);
    assert.equal(atChoice?.state.nodeId, "c1");
    const applied = await playthroughs.applyChoice("guest", created.playthrough.id, "help");
    assert.equal(applied.ok, true);
    if (!applied.ok) return;
    assert.equal(applied.playthrough.choices.at(-1)?.optionId, "help");
    assert.equal(applied.playthrough.state.relationships.ana.trust, 15);
    assert.equal(applied.playthrough.variables.some((v) => v.slot === "flag" && v.key === "helped" && v.value === true), true);
    assert.deepEqual(applied.playthrough.events, []);
    assert.deepEqual(applied.playthrough.knowledge, []);
  });

  test("deux parties du même joueur ne partagent ni relations, ni souvenirs, ni position", async () => {
    const { playthroughs } = repo();
    const first = await playthroughs.create("p1", "alpha");
    assert.ok(first.ok);
    if (!first.ok) return;
    await untilChoice(playthroughs, "p1", first.playthrough.id);
    const helped = await playthroughs.applyChoice("p1", first.playthrough.id, "help");
    assert.ok(helped.ok);
    if (!helped.ok) return;

    const second = await playthroughs.create("p1", "alpha");
    assert.ok(second.ok);
    if (!second.ok) return;
    assert.equal(second.playthrough.id === first.playthrough.id, false);
    assert.equal((await playthroughs.load("p1", first.playthrough.id))?.status, "archived");
    assert.equal(second.playthrough.status, "active");
    assert.equal(second.playthrough.state.nodeId, "intro");
    assert.equal(second.playthrough.state.relationships.ana.trust, 5);
    assert.equal(helped.playthrough.state.relationships.ana.trust, 15);

    await untilChoice(playthroughs, "p1", second.playthrough.id);
    const betrayed = await playthroughs.applyChoice("p1", second.playthrough.id, "betray");
    assert.ok(betrayed.ok);
    if (!betrayed.ok) return;

    const archived = await playthroughs.load("p1", first.playthrough.id);
    const active = await playthroughs.active("p1", "alpha");
    assert.equal(archived?.state.relationships.ana.trust, 15);
    assert.equal(archived?.state.nodeId, "e1");
    assert.equal(relationshipsOf(active!).ana.trust, -15);
    assert.equal(active?.state.nodeId, "betrayed");
    assert.notDeepEqual(archived?.choices.map((c) => c.optionId), active?.choices.map((c) => c.optionId));
    assert.equal(archived?.knowledge.length, 0);
  });

  test("les fins déjà obtenues restent au niveau du joueur et de l'histoire", async () => {
    const { playthroughs, progress } = repo();
    const first = await playthroughs.create("p1", "alpha");
    assert.ok(first.ok);
    if (!first.ok) return;
    await untilChoice(playthroughs, "p1", first.playthrough.id);
    const left = await playthroughs.applyChoice("p1", first.playthrough.id, "leave");
    assert.ok(left.ok);
    if (!left.ok) return;
    assert.equal(left.playthrough.state.endingId, "early");
    await reflectActivePlaythrough(progress, "p1", left.playthrough);

    const second = await playthroughs.create("p1", "alpha");
    assert.ok(second.ok);
    if (!second.ok) return;
    await reflectActivePlaythrough(progress, "p1", second.playthrough);
    const saved = await progress.load("p1", "alpha");
    assert.deepEqual(saved?.progress.endingsReached, ["early"]);
    assert.equal(second.playthrough.state.endingId, null);
    assert.equal(playthroughToProgress(second.playthrough, saved?.progress.endingsReached ?? []).endingsReached.includes("early"), true);
  });

  test("un saut inventé est refusé et laisse la partie inchangée", async () => {
    const { playthroughs } = repo();
    const created = await playthroughs.create("p1", "alpha");
    assert.ok(created.ok);
    if (!created.ok) return;
    const atChoice = await untilChoice(playthroughs, "p1", created.playthrough.id);
    const rejected = await playthroughs.applyChoice("p1", created.playthrough.id, "vault");
    assert.equal(rejected.ok, false);
    if (rejected.ok) return;
    assert.equal(rejected.reason, "illegal_choice");
    assert.equal(rejected.playthrough?.state.nodeId, "c1");
    assert.equal(atChoice?.revision, rejected.playthrough?.revision);
    assert.equal(rejected.playthrough?.choices.length, 0);
  });

  test("deux histoires restent indépendantes", async () => {
    const { playthroughs } = repo();
    const a = await playthroughs.create("p1", "alpha");
    const b = await playthroughs.create("p1", "beta");
    assert.ok(a.ok && b.ok);
    if (!a.ok || !b.ok) return;
    await untilChoice(playthroughs, "p1", a.playthrough.id);
    await playthroughs.applyChoice("p1", a.playthrough.id, "help");
    assert.equal((await playthroughs.active("p1", "beta"))?.state.nodeId, "intro");
    assert.equal((await playthroughs.active("p1", "alpha"))?.state.relationships.ana.trust, 15);
  });
});
