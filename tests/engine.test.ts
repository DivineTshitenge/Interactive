import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { parseSaveRecord } from "@/data/progress/serialize";
import { SAVE_FORMAT_VERSION } from "@/data/progress/types";
import { applyEffects, describeConsequences, evaluateCondition, firstMatchingVariant, getChoiceAvailability, listChoices } from "@/engine/choices";
import { resolveLine } from "@/engine/dialogue";
import { advance, choose, extractConsequences, getCurrentNode, getOutcome, initialConsequences, startChapter } from "@/engine/narrative/engine";
import { resolveStage } from "@/engine/narrative/presentation";
import type { ChoiceNode, DialogueNode, GameState, StoryNarrative } from "@/engine/narrative/types";
import { validateNarrative } from "@/engine/narrative/validate";
import { adjustAffinity, DEFAULT_RELATIONSHIP_STATS, getAffinity, getTier } from "@/engine/relationships";
import { ask, chapter, end, makeNarrative, say, scene } from "./fixtures";

const story = makeNarrative();
const atFirstChoice = () => advance(story, startChapter(story, "alpha-1"));
const afterFirstChoice = (id: string) => choose(story, atFirstChoice(), id);
const secondChapter = (id: string) => startChapter(story, "alpha-2", extractConsequences(afterFirstChoice(id)));
const atSecondChoice = (id: string) => advance(story, secondChapter(id));
const availability = (state: GameState, id: string) =>
  getChoiceAvailability((getCurrentNode(story, state) as ChoiceNode).choices.find((c) => c.id === id)!, state, story);

function single(nodes: Parameters<typeof scene>[1], extra: Partial<StoryNarrative> = {}): StoryNarrative {
  return { ...makeNarrative("solo"), chapters: [chapter("solo", "solo-1", [scene("s", nodes)])], ...extra };
}

describe("embranchements", () => {
  test("un choix dirige vers sa propre branche", () => {
    assert.equal(afterFirstChoice("betray").nodeId, "betrayed");
    assert.equal(afterFirstChoice("help").sceneId, "crossroad");
  });

  test("un embranchement automatique suit la première condition remplie, sinon le repli", () => {
    assert.equal(secondChapter("help").nodeId, "warm");
    assert.equal(secondChapter("betray").nodeId, "cold");
  });

  test("les conditions composées et l'historique sont évalués", () => {
    const state = afterFirstChoice("help");
    const made = { type: "choice_made", nodeId: "c1", choiceId: "help" } as const;
    const never = { type: "flag", flag: "absent", equals: true } as const;
    assert.equal(evaluateCondition(made, state, story), true);
    assert.equal(evaluateCondition({ type: "any", conditions: [never, made] }, state, story), true);
    assert.equal(evaluateCondition({ type: "not", condition: made }, state, story), false);
    assert.equal(evaluateCondition({ type: "scene_visited", sceneId: "start" }, state, story), true);
  });

  test("une boucle d'embranchements est interrompue", () => {
    const loop = single([{ id: "b", type: "branch", branches: [], fallback: "b" }]);
    assert.throws(() => startChapter(loop, "solo-1"), /Boucle/);
  });

  test("sans choix disponible, le repli du nœud est suivi", () => {
    const n = single([ask("c", [{ id: "x", label: "x", next: "e", conditions: [{ type: "stat", stat: "courage", min: 9 }] }], "e"), end("e")]);
    assert.equal(startChapter(n, "solo-1").status, "chapter_end");
  });
});

describe("conséquences des choix", () => {
  test("un choix modifie relations, statistiques, drapeaux et scènes", () => {
    const state = afterFirstChoice("help");
    assert.equal(state.relationships.ana.trust, 15);
    assert.equal(state.relationships.ana.affection, 4);
    assert.equal(state.stats.courage, 5);
    assert.equal(state.flags.helped, true);
    assert.deepEqual(state.unlockedScenes, ["vault"]);
    assert.deepEqual(state.history, [{ chapterId: "alpha-1", sceneId: "start", nodeId: "c1", choiceId: "help" }]);
  });

  test("l'état précédent n'est jamais modifié", () => {
    const before = atFirstChoice();
    const copy = structuredClone(before);
    choose(story, before, "help");
    assert.deepEqual(before, copy);
  });

  test("les statistiques restent dans leurs bornes", () => {
    const state = applyEffects(atFirstChoice(), [{ type: "stat", stat: "courage", delta: 50 }, { type: "stat", stat: "inconnue", delta: 1 }], story);
    assert.deepEqual(state.stats, { courage: 10 });
  });

  test("une possibilité fermée ne peut plus être choisie", () => {
    const state = atSecondChoice("betray");
    assert.equal(availability(state, "ally"), "closed");
    assert.equal(choose(story, state, "ally"), state);
    assert.equal(availability(atSecondChoice("help"), "ally"), "available");
  });

  test("un choix soumis à une statistique est verrouillé sous le seuil", () => {
    assert.equal(availability(atSecondChoice("betray"), "brave"), "locked");
    assert.equal(availability(atSecondChoice("help"), "brave"), "available");
  });

  test("les choix premium restent bloqués", () => {
    const choice = { id: "p", label: "p", next: "x", cost: { currency: "diamonds" as const, amount: 5 } };
    assert.equal(getChoiceAvailability(choice, atFirstChoice(), story), "requires_payment");
  });

  test("les conséquences visibles sont décrites", () => {
    const events = describeConsequences(atFirstChoice(), afterFirstChoice("help"), story);
    assert.deepEqual(events.map((e) => e.type).sort(), ["relationship", "relationship", "scene_unlocked", "stat"]);
    assert.ok(describeConsequences(atFirstChoice(), afterFirstChoice("betray"), story).some((e) => e.type === "path_closed"));
  });
});

describe("relations", () => {
  test("chaque statistique relationnelle évolue indépendamment", () => {
    const state = afterFirstChoice("betray");
    assert.deepEqual(state.relationships.ana, { affection: 0, trust: -15, rivalry: 15 });
  });

  test("le jeu par défaut couvre affection, confiance, amitié et rivalité", () => {
    assert.deepEqual(DEFAULT_RELATIONSHIP_STATS.map((s) => s.id), ["affection", "trust", "friendship", "rivalry"]);
    let rel = adjustAffinity({}, "bob", 500, "friendship");
    rel = adjustAffinity(rel, "bob", -10, "rivalry");
    assert.equal(getAffinity(rel, "bob", "friendship"), 100);
    assert.equal(getAffinity(rel, "bob", "rivalry"), 0);
    assert.equal(getAffinity(rel, "inconnu", "trust"), 0);
    assert.equal(getTier(100), "close");
  });

  test("une histoire peut définir ses propres statistiques relationnelles", () => {
    const defs = [{ id: "respect", label: "Respect", min: 0, max: 5, initial: 1 }];
    assert.equal(getAffinity(adjustAffinity({}, "bob", 2, undefined, defs), "bob", "respect", defs), 3);
    assert.deepEqual(adjustAffinity({}, "bob", 2, "affection", defs), {});
  });
});

describe("transitions entre scènes", () => {
  test("changer de scène met à jour le décor et l'historique des visites", () => {
    const state = afterFirstChoice("help");
    assert.equal(state.sceneId, "crossroad");
    assert.equal(state.stage?.background, "bg/crossroad");
    assert.deepEqual(state.visitedScenes, ["start", "crossroad"]);
  });

  test("une scène verrouillée n'est accessible qu'une fois débloquée", () => {
    const locked = atSecondChoice("betray");
    assert.equal(availability(locked, "vault"), "locked");
    assert.ok(!listChoices(getCurrentNode(story, locked) as ChoiceNode, locked, story).some((c) => c.choice.id === "vault"));
    assert.equal(choose(story, atSecondChoice("help"), "vault").sceneId, "vault");
  });

  test("une transition vers une scène inaccessible emprunte le repli et applique ses effets d'entrée", () => {
    const state = advance(story, choose(story, atSecondChoice("help"), "alone"));
    assert.equal(state.sceneId, "pit");
    assert.equal(state.stats.courage, 0);
    assert.ok(!state.visitedScenes.includes("cellar"));
  });

  test("fermer la voie d'une scène la rend inaccessible", () => {
    const n = { ...makeNarrative("solo"), chapters: [chapter("solo", "solo-1", [
      scene("a", [say("x", { sceneId: "b" }, { effects: [{ type: "close_path", pathId: "door" }] })]),
      scene("b", [end("y")], { pathId: "door", fallbackSceneId: "c" }),
      scene("c", [end("z")]),
    ])] };
    assert.equal(advance(n, startChapter(n, "solo-1")).sceneId, "c");
  });
});

describe("fins", () => {
  test("des parcours différents mènent à des fins différentes", () => {
    assert.equal(choose(story, atSecondChoice("help"), "ally").endingId, "good");
    assert.equal(choose(story, atSecondChoice("help"), "vault").endingId, "secret");
    assert.equal(advance(story, choose(story, atSecondChoice("betray"), "alone")).endingId, "bad");
  });

  test("un choix peut déclencher immédiatement une fin", () => {
    const state = afterFirstChoice("leave");
    assert.equal(state.status, "story_end");
    assert.equal(getOutcome(story, state)?.title, "Précoce");
    assert.equal(advance(story, state), state);
  });

  test("une fin de chapitre ne termine pas l'histoire", () => {
    const state = afterFirstChoice("help");
    assert.equal(state.status, "chapter_end");
    assert.equal(state.endingId, null);
  });
});

describe("validation", () => {
  test("le scénario de test est valide", () => assert.deepEqual(validateNarrative(story, ["ana"]), []));

  test("les erreurs de scénario sont signalées", () => {
    const broken = single([say("a", "nulle-part", { speakerId: "intrus", effects: [{ type: "stat", stat: "magie", delta: 1 }] })]);
    const errors = validateNarrative(broken, ["ana"]).join("\n");
    assert.match(errors, /nulle-part/);
    assert.match(errors, /intrus/);
    assert.match(errors, /magie/);
    assert.match(errors, /fin inaccessible/);
  });
});

describe("mémoire narrative", () => {
  const memory = (nodes: Parameters<typeof scene>[1], extra: Partial<StoryNarrative> = {}): StoryNarrative =>
    single(nodes, {
      variables: [
        { id: "heat", label: "Tension", kind: "number", initial: 1, min: 0, max: 5 },
        { id: "open", label: "Ouvert", kind: "boolean", initial: false },
        { id: "city", label: "Ville", kind: "text", initial: "kin" },
      ],
      events: [{ id: "raid", label: "Descente" }],
      facts: [{ id: "secret", label: "Le secret" }],
      ...extra,
    });

  test("les variables typées, les statistiques et les relations se lisent comme variables", () => {
    const n = memory([
      say("d", "e", { effects: [
        { type: "set_variable", variable: "heat", delta: 2 },
        { type: "set_variable", variable: "open", value: true },
        { type: "set_variable", variable: "city", value: "goma" },
      ] }),
      end("e"),
    ]);
    const state = startChapter(n, "solo-1");
    assert.equal(state.variables?.heat, 3);
    assert.equal(evaluateCondition({ type: "variable", variable: "heat", min: 3 }, state, n), true);
    assert.equal(evaluateCondition({ type: "variable", variable: "open", equals: true }, state, n), true);
    assert.equal(evaluateCondition({ type: "variable", variable: "city", equals: "goma" }, state, n), true);
    assert.equal(evaluateCondition({ type: "variable", variable: "courage", min: 2 }, state, n), true);
    const helped = afterFirstChoice("help");
    assert.equal(evaluateCondition({ type: "variable", variable: "trust", characterId: "ana", min: 10 }, helped, story), true);
  });

  test("un événement est noté et une connaissance n'est accordée qu'aux personnages présents", () => {
    const n = memory([
      say("d", "e", {
        stage: { background: "bg/room", characters: [{ characterId: "ana", position: "left" }] },
        effects: [
          { type: "record_event", eventId: "raid" },
          { type: "grant_knowledge", factId: "secret", characterId: "ana", source: "witnessed" },
          { type: "grant_knowledge", factId: "secret", characterId: "bob", source: "told" },
        ],
      }),
      end("e"),
    ]);
    const state = startChapter(n, "solo-1");
    assert.deepEqual(state.events, ["raid"]);
    assert.equal(evaluateCondition({ type: "event_occurred", eventId: "raid" }, state, n), true);
    assert.equal(evaluateCondition({ type: "knows", characterId: "ana", factId: "secret", source: "witnessed" }, state, n), true);
    assert.equal(evaluateCondition({ type: "knows", characterId: "bob", factId: "secret" }, state, n), false);
  });

  test("la première variante dont les conditions passent l'emporte, sinon le repli", () => {
    const n = memory([{
      id: "d", type: "dialogue", kind: "narration", speakerId: null, text: "repli", next: "e",
      variants: [
        { conditions: [{ type: "variable", variable: "open", equals: true }], text: "ouvert" },
        { conditions: [{ type: "variable", variable: "heat", min: 1 }], text: "tiède" },
      ],
    }, end("e")]);
    const state = startChapter(n, "solo-1");
    const node = getCurrentNode(n, state) as DialogueNode;
    assert.equal(resolveLine(node, [], undefined, { state, narrative: n }).text, "tiède");
    const opened = applyEffects(state, [{ type: "set_variable", variable: "open", value: true }], n);
    assert.equal(firstMatchingVariant(node.variants, opened, n)?.text, "ouvert");
    assert.equal(resolveLine(node, []).text, "repli");
  });

  test("une variante de scène choisit expression, animation et illustration", () => {
    const n = memory([say("d", "e"), end("e")], {});
    n.chapters[0].scenes.s.stage = {
      background: "bg/room",
      characters: [{
        characterId: "ana", position: "left", expression: "neutre", animation: "breathe",
        variants: [{ conditions: [{ type: "variable", variable: "heat", min: 1 }], expression: "colere", animation: "angry", illustration: "art/ana-colere" }],
      }],
      variants: [{ conditions: [{ type: "variable", variable: "heat", min: 1 }], background: "bg/fire" }],
    };
    const state = startChapter(n, "solo-1");
    const resolved = resolveStage(n.chapters[0].scenes.s.stage!, state, n);
    assert.equal(resolved.background, "bg/fire");
    assert.equal(resolved.characters[0].expression, "colere");
    assert.equal(resolved.characters[0].animation, "angry");
    assert.equal(resolved.characters[0].illustration, "art/ana-colere");
    assert.equal(state.stage?.background, "bg/fire");
  });

  test("un choix important reste facultatif et les sauvegardes v1 restent lisibles", () => {
    const n = single([ask("c", [{ id: "x", label: "x", next: "e", important: true }]), end("e")], { endings: [] });
    assert.deepEqual(validateNarrative(n, ["ana"]), []);
    const fresh = startChapter(story, "alpha-1");
    const v1 = structuredClone(fresh);
    delete v1.variables;
    delete v1.events;
    delete v1.knowledge;
    const record = parseSaveRecord({
      formatVersion: SAVE_FORMAT_VERSION,
      playerId: "p1",
      storyId: v1.storyId,
      revision: 1,
      savedAt: "2026-12-31T10:00:00.000Z",
      progress: {
        storyId: v1.storyId,
        currentChapterId: v1.chapterId,
        currentSceneId: v1.sceneId,
        completedChapterIds: [],
        checkpoint: v1,
        chapterEntries: { [v1.chapterId]: extractConsequences(v1) },
        endingsReached: [],
        updatedAt: "2026-12-31T10:00:00.000Z",
      },
    });
    assert.ok(record);
    const resumed = startChapter(story, "alpha-2", extractConsequences(record!.progress.checkpoint!));
    assert.equal(resumed.stats.courage, 2);
    assert.deepEqual(resumed.events, []);
    assert.deepEqual(initialConsequences(story).variables, {});
  });

  test("une variable, un événement ou un fait inconnus sont signalés", () => {
    const n = memory([say("d", "e", { effects: [
      { type: "set_variable", variable: "ghost", value: 1 },
      { type: "record_event", eventId: "missing" },
      { type: "grant_knowledge", factId: "nope", characterId: "ana", source: "present" },
    ] }), end("e")]);
    const errors = validateNarrative(n, ["ana"]).join("\n");
    assert.match(errors, /ghost/);
    assert.match(errors, /missing/);
    assert.match(errors, /nope/);
  });
});
