import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { getCurrentNode } from "@/engine/narrative/engine";
import type { ChoiceNode, DialogueNode } from "@/engine/narrative/types";
import { buildSceneGraph, conditionsContradict } from "@/studio/graph";
import { createStory, fromBundledStory, normalizeStory, toNarrative, type StudioStory } from "@/studio/model";
import { createPreviewStore, startPreview } from "@/studio/preview";
import * as edit from "@/studio/script";
import { checkPublication } from "@/studio/validation";
import { ask, chapter, end, makeNarrative, NOW, say, scene } from "./fixtures";

const fill = (script: ReturnType<typeof edit.createScript>) => {
  const copy = structuredClone(script);
  for (const s of Object.values(copy.scenes)) for (const n of Object.values(s.nodes)) {
    if (n.type === "dialogue") n.text ||= "Bonjour";
    if (n.type === "choice") {
      n.prompt ||= "Alors ?";
      n.choices.forEach((c) => (c.label ||= "Oui"));
    }
  }
  return copy;
};

function story(): StudioStory {
  const doc: StudioStory = { ...createStory("Nuit à Limete"), synopsis: "Une nuit.", city: "Kinshasa", coverAsset: "media/covers/abcdefgh.png", categoryIds: ["drame"], tagline: "Accroche" };
  doc.chapters = [{ id: "ch0", title: "Ch 0", summary: "", durationMinutes: 5, isAvailable: true, script: fill(edit.createScript(doc.id, "ch0")) }];
  return doc;
}

describe("conditions contradictoires", () => {
  test("détecte un drapeau vrai et faux, un intervalle inversé et un any vide", () => {
    assert.equal(conditionsContradict([{ type: "flag", flag: "a", equals: true }, { type: "flag", flag: "a", equals: false }]), true);
    assert.equal(conditionsContradict([{ type: "flag", flag: "a", equals: true }, { type: "not", condition: { type: "flag", flag: "a", equals: true } }]), true);
    assert.equal(conditionsContradict([{ type: "stat", stat: "courage", min: 10, max: 5 }]), true);
    assert.equal(conditionsContradict([{ type: "any", conditions: [] }]), true);
    assert.equal(conditionsContradict([{ type: "flag", flag: "a", equals: true }, { type: "flag", flag: "b", equals: false }]), false);
    assert.equal(conditionsContradict([{ type: "any", conditions: [{ type: "flag", flag: "a", equals: true }, { type: "flag", flag: "a", equals: false }] }]), false);
  });

  test("détecte un événement et un souvenir incompatibles", () => {
    assert.equal(conditionsContradict([
      { type: "event_occurred", eventId: "lettre", equals: true },
      { type: "event_occurred", eventId: "lettre", equals: false },
    ]), true);
    assert.equal(conditionsContradict([
      { type: "knows", characterId: "lea", factId: "secret", equals: true },
      { type: "knows", characterId: "lea", factId: "secret", equals: false },
    ]), true);
    assert.equal(conditionsContradict([
      { type: "variable", variable: "mood", equals: "calme" },
      { type: "variable", variable: "mood", equals: "en colère" },
    ]), true);
  });
});

describe("graphe des scènes", () => {
  test("signale une scène sans sortie, un choix sans suite, une scène inaccessible et une branche sans fin", () => {
    const looping = chapter("x", "c", [
      scene("a", [ask("q", [{ id: "1", label: "Aller", next: { sceneId: "b" } }, { id: "2", label: "Cassé", next: "introuvable" }])]),
      scene("b", [say("loop", { sceneId: "a" })]),
      scene("orphan", [end("e")]),
    ]);
    const graph = buildSceneGraph(looping);
    const kinds = new Set(graph.issues.map((i) => i.kind));
    assert.ok(kinds.has("choice-no-next"));
    assert.ok(kinds.has("unreachable"));
    assert.ok(kinds.has("no-ending"));
    assert.ok(graph.nodes.some((n) => n.id === "a" && n.isStart));
    assert.ok(graph.edges.some((e) => e.from === "a" && e.to === "b"));
  });

  test("une scène qui mène à une fin n'est pas signalée sans fin", () => {
    const script = chapter("x", "c", [
      scene("start", [ask("q", [{ id: "1", label: "Partir", next: { endingId: "good" } }])]),
    ]);
    const graph = buildSceneGraph(script, [{ id: "good", title: "Bonne" }]);
    assert.equal(graph.issues.some((i) => i.kind === "no-ending" || i.kind === "no-exit"), false);
    assert.ok(graph.edges.some((e) => e.toKind === "ending"));
  });

  test("signale des conditions contradictoires sur un choix", () => {
    const script = chapter("x", "c", [
      scene("start", [
        ask("q", [{
          id: "1",
          label: "Impossible",
          next: { endingId: "good" },
          conditions: [{ type: "flag", flag: "a", equals: true }, { type: "flag", flag: "a", equals: false }],
        }]),
        end("e", "good"),
      ]),
    ]);
    assert.ok(buildSceneGraph(script).issues.some((i) => i.kind === "contradictory" && i.choiceId === "1"));
  });
});

describe("modèle mémoire du Studio", () => {
  test("toNarrative exporte variables, événements et faits", () => {
    const doc = story();
    doc.rules.variables = [{ id: "tension", label: "Tension", kind: "number", initial: 1, min: 0, max: 5 }];
    doc.rules.events = [{ id: "lettre", label: "Lettre ouverte" }];
    doc.rules.facts = [{ id: "secret", label: "Le secret" }];
    const narrative = toNarrative(doc);
    assert.deepEqual(narrative.variables, doc.rules.variables);
    assert.deepEqual(narrative.events, doc.rules.events);
    assert.deepEqual(narrative.facts, doc.rules.facts);
  });

  test("normalizeStory reprend les événements et faits utilisés dans le scénario", () => {
    const doc = story();
    const start = Object.values(doc.chapters[0].script!.scenes)[0];
    const node = start.nodes[start.startNodeId] as DialogueNode;
    node.effects = [{ type: "record_event", eventId: "pluie" }, { type: "grant_knowledge", factId: "secret", characterId: "lea", source: "told" }];
    const normalized = normalizeStory({ ...doc, rules: { ...doc.rules, events: [], facts: [] } });
    assert.ok(normalized.rules.events.some((e) => e.id === "pluie"));
    assert.ok(normalized.rules.facts.some((f) => f.id === "secret"));
  });

  test("repérage des références mémoire", () => {
    const doc = story();
    const start = Object.values(doc.chapters[0].script!.scenes)[0];
    const node = start.nodes[start.startNodeId] as DialogueNode;
    node.effects = [{ type: "set_variable", variable: "tension", value: 2 }, { type: "record_event", eventId: "lettre" }, { type: "grant_knowledge", factId: "secret", characterId: "lea", source: "present" }];
    const scripts = [doc.chapters[0].script!];
    assert.deepEqual(edit.collectVariables(scripts), ["tension"]);
    assert.deepEqual(edit.collectEvents(scripts), ["lettre"]);
    assert.deepEqual(edit.collectFacts(scripts), ["secret"]);
    assert.equal(edit.findUsages(scripts, { kind: "variable", id: "tension" }).length, 1);
    assert.equal(edit.findUsages(scripts, { kind: "event", id: "lettre" }).length, 1);
    assert.equal(edit.findUsages(scripts, { kind: "fact", id: "secret" }).length, 1);
  });

  test("une variante vide et une variable sans nom bloquent la publication", () => {
    const doc = story();
    const start = Object.values(doc.chapters[0].script!.scenes)[0];
    const node = start.nodes[start.startNodeId] as DialogueNode;
    node.variants = [{ conditions: [], text: "   " }];
    doc.rules.variables = [{ id: "x", label: "  ", kind: "boolean", initial: false }];
    const errors = checkPublication(doc).filter((i) => i.level === "error").map((i) => i.message);
    assert.ok(errors.some((m) => /variante de dialogue est vide/.test(m)));
    assert.ok(errors.some((m) => /variable d'histoire/.test(m)));
  });
});

describe("aperçu avec souvenirs", () => {
  test("reprend une combinaison de variables, d'événements et de souvenirs", () => {
    const n = makeNarrative();
    n.variables = [{ id: "tension", label: "Tension", kind: "number", initial: 0, min: 0, max: 5 }];
    n.events = [{ id: "lettre", label: "Lettre" }];
    n.facts = [{ id: "secret", label: "Secret" }];
    const p = startPreview(n, NOW, "alpha-1", {
      variables: { tension: 4 },
      events: ["lettre"],
      knowledge: [{ characterId: "ana", factId: "secret", source: "told" }],
    });
    assert.equal(p.checkpoint!.variables?.tension, 4);
    assert.deepEqual(p.checkpoint!.events, ["lettre"]);
    assert.deepEqual(p.checkpoint!.knowledge, [{ characterId: "ana", factId: "secret", source: "told" }]);
    assert.equal(p.currentChapterId, "alpha-1");
    assert.equal(getCurrentNode(n, p.checkpoint!)!.id, "intro");
    const store = createPreviewStore();
    assert.ok(store);
  });

  test("un choix important est conservé dans le scénario", () => {
    const doc = story();
    const start = Object.values(doc.chapters[0].script!.scenes)[0];
    const choice = Object.values(start.nodes).find((n): n is ChoiceNode => n.type === "choice");
    if (choice) choice.choices[0].important = true;
    else {
      const dialogue = start.nodes[start.startNodeId] as DialogueNode;
      dialogue.next = "c";
      start.nodes.c = { id: "c", type: "choice", prompt: "?", choices: [{ id: "yes", label: "Oui", next: dialogue.next, important: true }] };
    }
    const important = Object.values(toNarrative(doc).chapters[0].scenes).flatMap((s) => Object.values(s.nodes)).some((n) => n.type === "choice" && n.choices.some((c) => c.important));
    assert.equal(important, true);
  });

  test("la reprise d'une histoire embarquée conserve les champs mémoire s'ils existent", async () => {
    const n = makeNarrative();
    n.variables = [{ id: "tension", label: "Tension", kind: "number", initial: 0 }];
    n.events = [{ id: "lettre", label: "Lettre" }];
    n.facts = [{ id: "secret", label: "Secret" }];
    const doc = fromBundledStory({
      id: n.storyId,
      slug: "alpha",
      title: "Alpha",
      tagline: "",
      categoryIds: [],
      location: { city: "Kinshasa" },
      status: "ongoing",
      coverAsset: "c",
      bannerAsset: "c",
      backdropAsset: "c",
      accentColor: "#fff",
      chapterCount: 2,
      publishedAt: NOW.slice(0, 10),
      isFeatured: false,
      isRecommended: false,
      isDemo: true,
      synopsis: "",
      tags: [],
      metadata: {},
      characters: [],
      chapters: n.chapters.map((c, i) => ({ id: c.chapterId, number: i + 1, title: c.chapterId, summary: "", durationMinutes: 5, isAvailable: true })),
    }, n);
    assert.deepEqual(doc.rules.variables, n.variables);
    assert.deepEqual(doc.rules.events, n.events);
    assert.deepEqual(doc.rules.facts, n.facts);
  });
});
