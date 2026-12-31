import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { resolveLine } from "@/engine/dialogue";
import { startAtScene, startChapter } from "@/engine/narrative/engine";
import { applySceneOutfits, confirmLookChoice, displayAppearance, interpolateText, needsLookChoice, resolvePlayerName, sceneMusic } from "@/engine/narrative/presentation";
import { startStory } from "@/engine/progression";
import { duplicateScene, sceneIssues } from "@/studio/script";
import { startPreview } from "@/studio/preview";
import { makeNarrative, NOW, say, scene } from "./fixtures";

describe("présentation", () => {
  test("le nom du joueur remplace la variable sans toucher au reste", () => {
    assert.equal(interpolateText("Bonjour, {player_name}.", "Amina"), "Bonjour, Amina.");
    const line = resolveLine({ id: "d", type: "dialogue", kind: "speech", speakerId: "hero", text: "Je suis {player_name}.", next: "x" }, [{ id: "hero", name: "Héroïne" }], "Amina");
    assert.equal(line.text, "Je suis Amina.");
  });

  test("une ancienne sauvegarde garde le nom proposé", () => {
    const narrative = { ...makeNarrative(), playerSetup: { defaultPlayerName: "Lina" } };
    assert.equal(resolvePlayerName({}, narrative, "Héroïne"), "Lina");
    assert.equal(resolvePlayerName({ playerName: "Amina" }, narrative, "Héroïne"), "Amina");
  });

  test("la tenue imposée remplace la tenue choisie, la tenue de référence ne l'enregistre pas", () => {
    const chosen = { bodyId: "a1", outfit: { outfit: "robe" } };
    const forced = { bodyId: "a1", outfit: { outfit: "maison" } };
    const reference = { bodyId: "a1", outfit: { outfit: "soiree" } };
    const base = startChapter(makeNarrative(), "alpha-1");
    const state = { ...base, outfits: { hero: chosen } };
    const forcedScene = scene("s", [say("a", "a")], { outfits: { hero: { mode: "forced", appearance: forced } } });
    const next = applySceneOutfits(state, forcedScene);
    assert.deepEqual(next.outfits?.hero, forced);
    const refScene = scene("r", [say("a", "a")], { outfits: { hero: { mode: "reference", appearance: reference } } });
    assert.deepEqual(applySceneOutfits(next, refScene).outfits?.hero, forced);
    assert.deepEqual(displayAppearance("hero", chosen, next, refScene), reference);
  });

  test("le personnage principal choisit son look, les autres le reçoivent imposé", () => {
    const chosen = { bodyId: "a1", outfit: {}, lookId: "look-tailleur" };
    const imposed = { bodyId: "a1", outfit: {}, lookId: "look-ville" };
    const base = startChapter(makeNarrative(), "alpha-1");
    const choiceScene = scene("s", [say("a", "a")], { outfits: { hero: { mode: "choose" }, other: { mode: "forced", appearance: imposed } } });
    const entered = applySceneOutfits({ ...base, outfits: { hero: chosen } as Record<string, typeof chosen> }, choiceScene);
    assert.deepEqual(entered.outfits?.hero, chosen);
    assert.deepEqual(entered.outfits?.other, imposed);
    assert.equal(needsLookChoice(choiceScene, "hero", { ...entered, sceneId: "s", status: "playing" }), true);
    const confirmed = confirmLookChoice({ ...entered, sceneId: "s", status: "playing", lookChosenFor: undefined }, "hero", { ...chosen, lookId: "look-robe-fleurie" });
    assert.equal(confirmed.lookChosenFor, "s");
    assert.equal(confirmed.outfits?.hero.lookId, "look-robe-fleurie");
    assert.equal(needsLookChoice(choiceScene, "hero", confirmed), false);
  });

  test("la musique continue, se remplace ou s'arrête", () => {
    const first = sceneMusic(scene("a", [say("a", "a")], { audio: "music/a.mp3" }), null);
    assert.equal(first.asset, "music/a.mp3");
    const continued = sceneMusic(scene("b", [say("b", "b")], { soundtrack: { music: { mode: "continue" } } }), first);
    assert.equal(continued.asset, "music/a.mp3");
    const stopped = sceneMusic(scene("c", [say("c", "c")], { soundtrack: { music: { mode: "stop" } } }), continued);
    assert.equal(stopped.asset, null);
  });

  test("le nom et la tenue survivent au démarrage et à l'aperçu d'une scène", () => {
    const narrative = makeNarrative();
    const progress = startStory(narrative, NOW, null, { playerName: "Amina", outfits: { hero: { bodyId: "a1", outfit: {} } } });
    assert.equal(progress.checkpoint?.playerName, "Amina");
    const preview = startPreview(narrative, NOW, "alpha-1", {}, "crossroad");
    assert.equal(preview.checkpoint?.sceneId, "crossroad");
    const direct = startAtScene(narrative, "alpha-1", "crossroad", undefined);
    assert.equal(direct.sceneId, "crossroad");
  });

  test("dupliquer une scène et signaler un choix sans suite", () => {
    const narrative = makeNarrative();
    const script = narrative.chapters[0];
    const copy = duplicateScene(script, "start");
    assert.notEqual(copy.sceneId, "start");
    assert.equal(Object.keys(copy.script.scenes).length, Object.keys(script.scenes).length + 1);
    const broken = structuredClone(script);
    const choice = Object.values(broken.scenes.start.nodes).find((n) => n.type === "choice");
    if (choice?.type === "choice") choice.choices[0].next = "introuvable";
    assert.ok(sceneIssues(broken).some((i) => i.message.includes("relié")));
  });
});
