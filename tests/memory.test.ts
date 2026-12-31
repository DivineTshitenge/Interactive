import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { applyEffects, evaluateCondition, firstMatchingVariant, getChoiceAvailability, listChoices } from "@/engine/choices";
import { resolveLine } from "@/engine/dialogue";
import { advance, choose, extractConsequences, getCurrentNode, startChapter } from "@/engine/narrative/engine";
import type {
  BranchNode,
  ChoiceNode,
  Consequences,
  DialogueNode,
  GameState,
  Scene,
  Stage,
  StoryNarrative,
  StoryNode,
  Target,
} from "@/engine/narrative/types";
import { validateNarrative } from "@/engine/narrative/validate";
import { ask, chapter, end, say, scene } from "./fixtures";

const VARS: NonNullable<StoryNarrative["variables"]> = [
  { id: "heat", label: "Tension", kind: "number", initial: 1, min: 0, max: 5 },
  { id: "open", label: "Ouvert", kind: "boolean", initial: false },
  { id: "city", label: "Ville", kind: "text", initial: "kin" },
];
const EVENTS: NonNullable<StoryNarrative["events"]> = [
  { id: "confession", label: "Confession" },
  { id: "raid", label: "Descente" },
  { id: "delayed", label: "Conséquence tardive" },
];
const FACTS: NonNullable<StoryNarrative["facts"]> = [
  { id: "secret", label: "Le secret" },
  { id: "letter", label: "La lettre" },
  { id: "rumor", label: "La rumeur" },
];
const ENDINGS: StoryNarrative["endings"] = [
  { id: "good", title: "Bonne", text: "…", kind: "good" },
  { id: "bad", title: "Mauvaise", text: "…", kind: "bad" },
  { id: "secret", title: "Secrète", text: "…", kind: "secret" },
  { id: "quiet", title: "Silencieuse", text: "…", kind: "neutral" },
  { id: "tense", title: "Tendue", text: "…", kind: "bad" },
  { id: "late", title: "Tardive", text: "…", kind: "neutral" },
];

function onStage(...ids: string[]): Stage {
  const positions = ["left", "center", "right"] as const;
  return {
    background: "bg/room",
    characters: ids.map((characterId, i) => ({ characterId, position: positions[Math.min(i, 2)] })),
  };
}

function fork(id: string, branches: BranchNode["branches"], fallback: Target): BranchNode {
  return { id, type: "branch", branches, fallback };
}

function tale(nodes: StoryNode[], extra: Partial<StoryNarrative> = {}, sceneExtra: Partial<Scene> = {}): StoryNarrative {
  const { chapters, storyId: givenId, ...rest } = extra;
  const storyId = givenId ?? "mem";
  return {
    schemaVersion: 2,
    stats: [{ id: "courage", label: "Courage", min: 0, max: 10, initial: 2 }],
    relationshipStats: [
      { id: "affection", label: "Affection", min: -100, max: 100, initial: 0 },
      { id: "trust", label: "Confiance", min: -100, max: 100, initial: 0 },
    ],
    variables: VARS,
    events: EVENTS,
    facts: FACTS,
    endings: ENDINGS,
    ...rest,
    storyId,
    chapters: chapters ?? [chapter(storyId, `${storyId}-1`, [scene("s", nodes, sceneExtra)])],
  };
}

function untilChoice(narrative: StoryNarrative, state: GameState): GameState {
  let current = state;
  for (let i = 0; i < 30; i++) {
    if (current.status !== "playing") return current;
    const node = getCurrentNode(narrative, current);
    if (!node || node.type === "choice") return current;
    if (node.type !== "dialogue") return current;
    current = advance(narrative, current);
  }
  return current;
}

function play(narrative: StoryNarrative, chapterId: string, choices: string[] = [], carry?: Partial<Consequences>): GameState {
  let state = untilChoice(narrative, startChapter(narrative, chapterId, carry));
  for (const id of choices) state = untilChoice(narrative, choose(narrative, state, id));
  return state;
}

function nextChapter(narrative: StoryNarrative, from: GameState, chapterId: string, choices: string[] = []): GameState {
  return play(narrative, chapterId, choices, extractConsequences(from));
}

function availability(narrative: StoryNarrative, state: GameState, id: string) {
  return getChoiceAvailability((getCurrentNode(narrative, state) as ChoiceNode).choices.find((c) => c.id === id)!, state, narrative);
}

function lineOf(narrative: StoryNarrative, state: GameState) {
  return resolveLine(getCurrentNode(narrative, state) as DialogueNode, [], undefined, { state, narrative }).text;
}

/** Histoire à deux chapitres : souvenirs, choix antérieur, conséquence différée et fins. */
function makeMemoryNarrative(): StoryNarrative {
  return tale([], {
    storyId: "memoire",
    chapters: [
      chapter("memoire", "mem-1", [
        scene("salon", [
          say("intro", "c1"),
          ask("c1", [
            {
              id: "confide", label: "Confier", next: { sceneId: "street" }, important: true,
              effects: [
                { type: "grant_knowledge", factId: "secret", characterId: "ana", source: "told" },
                { type: "record_event", eventId: "confession" },
                { type: "set_variable", variable: "heat", delta: 2 },
                { type: "set_variable", variable: "city", value: "goma" },
              ],
            },
            {
              id: "raid", label: "Descente", next: { sceneId: "street" },
              effects: [
                { type: "record_event", eventId: "raid" },
                { type: "grant_knowledge", factId: "secret", characterId: "ana", source: "witnessed" },
                { type: "grant_knowledge", factId: "secret", characterId: "bob", source: "told" },
                { type: "set_variable", variable: "heat", value: 5 },
              ],
            },
            {
              id: "silence", label: "Taire", next: { sceneId: "street" },
              effects: [{ type: "set_variable", variable: "heat", value: 0 }],
            },
            {
              id: "letter", label: "Lettre", next: { sceneId: "street" },
              effects: [{ type: "grant_knowledge", factId: "letter", characterId: "ana", source: "present" }],
            },
            {
              id: "push", label: "Pousser", next: { sceneId: "street" },
              effects: [{ type: "set_variable", variable: "heat", value: 5 }],
            },
          ]),
        ], { stage: onStage("ana") }),
        scene("street", [
          {
            id: "greet", type: "dialogue", kind: "narration", speakerId: null, text: "Personne ne sait.", next: "e1",
            variants: [
              { conditions: [{ type: "knows", characterId: "ana", factId: "secret" }], text: "Ana se souvient." },
              { conditions: [{ type: "knows", characterId: "bob", factId: "secret" }], text: "Bob se souvient." },
            ],
            effects: [
              { type: "grant_knowledge", factId: "rumor", characterId: "bob", source: "present" },
              { type: "grant_knowledge", factId: "rumor", characterId: "lea", source: "told" },
            ],
          },
          end("e1"),
        ], { stage: onStage("ana", "bob") }),
      ]),
      chapter("memoire", "mem-2", [
        scene("gate", [
          fork("b1", [
            {
              id: "shared",
              conditions: [
                { type: "knows", characterId: "ana", factId: "secret" },
                { type: "event_occurred", eventId: "confession" },
              ],
              next: { endingId: "good" },
            },
            {
              id: "raid-secret",
              conditions: [
                { type: "event_occurred", eventId: "raid" },
                { type: "knows", characterId: "ana", factId: "secret" },
                { type: "not", condition: { type: "knows", characterId: "bob", factId: "secret" } },
              ],
              next: { endingId: "secret" },
            },
            {
              id: "quiet-path",
              conditions: [{ type: "choice_made", chapterId: "mem-1", nodeId: "c1", choiceId: "silence" }],
              next: { endingId: "quiet" },
            },
            {
              id: "tense-path",
              conditions: [{ type: "variable", variable: "heat", min: 5 }],
              next: { endingId: "tense" },
            },
          ], "plain"),
          {
            id: "plain", type: "dialogue", kind: "narration", speakerId: null, text: "Rien n'a filtré.", next: "c2",
            variants: [
              { conditions: [{ type: "knows", characterId: "bob", factId: "secret" }], text: "Bob connaît le secret." },
              { conditions: [{ type: "knows", characterId: "ana", factId: "letter" }], text: "Ana a lu la lettre." },
            ],
          },
          ask("c2", [
            {
              id: "press", label: "Insister", next: "judge",
              conditions: [{ type: "knows", characterId: "ana", factId: "letter" }],
              effects: [
                { type: "set_variable", variable: "heat", delta: 5 },
                { type: "set_variable", variable: "open", value: true },
                { type: "record_event", eventId: "delayed" },
              ],
            },
            {
              id: "confront", label: "Confronter", next: { endingId: "secret" },
              conditions: [{ type: "knows", characterId: "bob", factId: "secret" }],
              hiddenWhenLocked: true,
            },
            { id: "leave", label: "Partir", next: "judge" },
          ]),
          fork("judge", [{
            conditions: [
              { type: "event_occurred", eventId: "delayed" },
              { type: "variable", variable: "heat", min: 5 },
              { type: "variable", variable: "open", equals: true },
            ],
            next: { endingId: "late" },
          }], { endingId: "bad" }),
        ]),
      ]),
    ],
  });
}

const story = makeMemoryNarrative();
const after = (choice: string) => choose(story, play(story, "mem-1", []), choice);
const finish = (choice: string, later: string[] = []) => nextChapter(story, after(choice), "mem-2", later);

describe("branches de mémoire", () => {
  test("le scénario de mémoire est valide", () => {
    assert.deepEqual(validateNarrative(story, ["ana", "bob", "lea"]), []);
  });

  test("une branche suit une variable, un événement, une connaissance ou un choix d'un autre chapitre", () => {
    assert.equal(finish("confide").endingId, "good");
    assert.equal(finish("raid").endingId, "secret");
    assert.equal(finish("silence").endingId, "quiet");
    assert.equal(finish("push").endingId, "tense");
  });

  test("un choix antérieur n'est vu dans un autre chapitre que si le chapitre est nommé", () => {
    const state = finish("silence");
    assert.equal(evaluateCondition({ type: "choice_made", chapterId: "mem-1", nodeId: "c1", choiceId: "silence" }, state, story), true);
    assert.equal(evaluateCondition({ type: "choice_made", nodeId: "c1", choiceId: "silence" }, state, story), false);
    assert.equal(evaluateCondition({ type: "choice_made", chapterId: "mem-1", nodeId: "c1", choiceId: "raid" }, state, story), false);
  });

  test("un choix du même chapitre oriente l'embranchement suivant", () => {
    const n = tale([
      ask("c", [{ id: "x", label: "x", next: "b" }, { id: "y", label: "y", next: "b" }]),
      fork("b", [{ conditions: [{ type: "choice_made", nodeId: "c", choiceId: "x" }], next: { endingId: "good" } }], { endingId: "bad" }),
    ]);
    assert.equal(play(n, "mem-1", ["x"]).endingId, "good");
    assert.equal(play(n, "mem-1", ["y"]).endingId, "bad");
  });

  test("la première branche dont toutes les conditions passent l'emporte, sinon le repli", () => {
    const n = tale([
      fork("b", [
        { conditions: [{ type: "variable", variable: "heat", min: 5 }], next: "hot" },
        { conditions: [{ type: "variable", variable: "heat", min: 1 }], next: "warm" },
      ], "cold"),
      say("hot", "e"), say("warm", "e"), say("cold", "e"), end("e"),
    ]);
    assert.equal(startChapter(n, "mem-1").nodeId, "warm");
    assert.equal(startChapter(n, "mem-1", { variables: { heat: 5 } }).nodeId, "hot");
    assert.equal(startChapter(n, "mem-1", { variables: { heat: 0 } }).nodeId, "cold");
  });

  test("une branche numérique, booléenne ou textuelle suit les bornes et l'égalité", () => {
    const n = tale([
      fork("b", [
        { conditions: [{ type: "variable", variable: "city", equals: "goma" }], next: "city" },
        { conditions: [{ type: "variable", variable: "open", equals: true }], next: "opened" },
        { conditions: [{ type: "variable", variable: "heat", min: 0, max: 0 }], next: "min" },
        { conditions: [{ type: "variable", variable: "heat", equals: 5 }], next: "max" },
      ], "other"),
      say("city", "e"), say("opened", "e"), say("min", "e"), say("max", "e"), say("other", "e"), end("e"),
    ]);
    assert.equal(startChapter(n, "mem-1", { variables: { city: "goma" } }).nodeId, "city");
    assert.equal(startChapter(n, "mem-1", { variables: { open: true } }).nodeId, "opened");
    assert.equal(startChapter(n, "mem-1", { variables: { heat: 0 } }).nodeId, "min");
    assert.equal(startChapter(n, "mem-1", { variables: { heat: 5 } }).nodeId, "max");
    assert.equal(startChapter(n, "mem-1", { variables: { heat: 2, city: "kin", open: false } }).nodeId, "other");
  });
});

describe("souvenirs", () => {
  test("un personnage présent apprend, un absent n'apprend pas, pour chaque source", () => {
    const salon = after("raid");
    assert.deepEqual(salon.knowledge, [
      { characterId: "ana", factId: "secret", source: "witnessed" },
      { characterId: "bob", factId: "rumor", source: "present" },
    ]);
    assert.equal(evaluateCondition({ type: "knows", characterId: "ana", factId: "secret", source: "witnessed" }, salon, story), true);
    assert.equal(evaluateCondition({ type: "knows", characterId: "bob", factId: "secret" }, salon, story), false);
    assert.equal(evaluateCondition({ type: "knows", characterId: "lea", factId: "rumor" }, salon, story), false);

    const told = after("confide");
    assert.ok(told.knowledge?.some((k) => k.characterId === "ana" && k.factId === "secret" && k.source === "told"));
    const letter = after("letter");
    assert.ok(letter.knowledge?.some((k) => k.characterId === "ana" && k.factId === "letter" && k.source === "present"));
  });

  test("la source witnessed, told ou present est distinguée", () => {
    const n = tale([say("d", "e", {
      stage: onStage("ana", "bob"),
      effects: [
        { type: "grant_knowledge", factId: "secret", characterId: "ana", source: "witnessed" },
        { type: "grant_knowledge", factId: "letter", characterId: "ana", source: "told" },
        { type: "grant_knowledge", factId: "rumor", characterId: "bob", source: "present" },
      ],
    }), end("e")]);
    const state = startChapter(n, "mem-1");
    assert.equal(evaluateCondition({ type: "knows", characterId: "ana", factId: "secret", source: "witnessed" }, state, n), true);
    assert.equal(evaluateCondition({ type: "knows", characterId: "ana", factId: "secret", source: "told" }, state, n), false);
    assert.equal(evaluateCondition({ type: "knows", characterId: "ana", factId: "letter", source: "told" }, state, n), true);
    assert.equal(evaluateCondition({ type: "knows", characterId: "bob", factId: "rumor", source: "present" }, state, n), true);
    assert.equal(evaluateCondition({ type: "knows", characterId: "ana", factId: "secret" }, state, n), true);
  });

  test("un effet d'entrée de scène n'accorde le souvenir qu'aux personnages déjà sur scène", () => {
    const present = tale([end("e")], {}, {
      stage: onStage("ana"),
      effects: [
        { type: "grant_knowledge", factId: "secret", characterId: "ana", source: "witnessed" },
        { type: "grant_knowledge", factId: "secret", characterId: "bob", source: "present" },
      ],
    });
    const learned = startChapter(present, "mem-1");
    assert.deepEqual(learned.knowledge, [{ characterId: "ana", factId: "secret", source: "witnessed" }]);

    const empty = tale([end("e")], {}, {
      stage: onStage(),
      effects: [{ type: "grant_knowledge", factId: "secret", characterId: "ana", source: "told" }],
    });
    assert.deepEqual(startChapter(empty, "mem-1").knowledge, []);
  });

  test("un personnage qui quitte la scène n'apprend plus, un décor conservé lui permet encore d'apprendre", () => {
    const leaves = tale([
      say("here", "gone", { stage: onStage("ana") }),
      say("gone", "e", {
        stage: onStage(),
        effects: [{ type: "grant_knowledge", factId: "secret", characterId: "ana", source: "told" }],
      }),
      end("e"),
    ]);
    assert.deepEqual(advance(leaves, startChapter(leaves, "mem-1")).knowledge, []);

    const stays = tale([
      say("here", "still", { stage: onStage("ana") }),
      say("still", "e", { effects: [{ type: "grant_knowledge", factId: "secret", characterId: "ana", source: "told" }] }),
      end("e"),
    ]);
    assert.deepEqual(advance(stays, startChapter(stays, "mem-1")).knowledge, [
      { characterId: "ana", factId: "secret", source: "told" },
    ]);
  });

  test("un souvenir déjà acquis n'est pas écrasé et un événement n'est pas dupliqué", () => {
    const n = tale([say("d", "e", { stage: onStage("ana") }), end("e")]);
    const state = startChapter(n, "mem-1");
    const once = applyEffects(state, [
      { type: "grant_knowledge", factId: "secret", characterId: "ana", source: "witnessed" },
      { type: "record_event", eventId: "raid" },
    ], n);
    const twice = applyEffects(once, [
      { type: "grant_knowledge", factId: "secret", characterId: "ana", source: "told" },
      { type: "record_event", eventId: "raid" },
    ], n);
    assert.deepEqual(twice.knowledge, [{ characterId: "ana", factId: "secret", source: "witnessed" }]);
    assert.deepEqual(twice.events, ["raid"]);
  });
});

describe("ignorance d'un secret", () => {
  test("sans le fait, la variante et la branche qui exigent knows ne se déclenchent pas", () => {
    const ignorant = after("silence");
    assert.equal(lineOf(story, ignorant), "Personne ne sait.");
    assert.equal(finish("silence").endingId, "quiet");

    const letter = after("letter");
    assert.equal(lineOf(story, letter), "Personne ne sait.");
    const plain = startChapter(story, "mem-2", extractConsequences(letter));
    assert.equal(plain.nodeId, "plain");
    assert.equal(lineOf(story, plain), "Ana a lu la lettre.");
    assert.notEqual(lineOf(story, plain), "Bob connaît le secret.");
    const gate = untilChoice(story, plain);
    assert.equal(availability(story, gate, "confront"), "locked");
    assert.ok(!listChoices(getCurrentNode(story, gate) as ChoiceNode, gate, story).some((c) => c.choice.id === "confront"));
    assert.equal(choose(story, gate, "confront"), gate);
  });

  test("un personnage ignorant ne débloque pas le choix ni la variante knows", () => {
    const n = tale([
      {
        id: "d", type: "dialogue" as const, kind: "speech" as const, speakerId: "ana", text: "Je ne sais rien.", next: "c",
        variants: [{ conditions: [{ type: "knows", characterId: "ana", factId: "secret" }], text: "Je sais tout." }],
      },
      ask("c", [
        { id: "use", label: "Révéler", next: { endingId: "secret" }, conditions: [{ type: "knows", characterId: "ana", factId: "secret" }] },
        { id: "go", label: "Partir", next: { endingId: "quiet" } },
      ]),
    ], {}, { stage: onStage("ana") });
    const state = startChapter(n, "mem-1");
    assert.equal(lineOf(n, state), "Je ne sais rien.");
    const atChoice = advance(n, state);
    assert.equal(availability(n, atChoice, "use"), "locked");
    assert.equal(play(n, "mem-1", ["go"]).endingId, "quiet");

    const aware = applyEffects(state, [{ type: "grant_knowledge", factId: "secret", characterId: "ana", source: "told" }], n);
    assert.equal(lineOf(n, aware), "Je sais tout.");
    assert.equal(availability(n, advance(n, aware), "use"), "available");
  });

  test("si l'ignorant avait su, une autre fin serait atteinte", () => {
    const raid = extractConsequences(after("raid"));
    assert.equal(startChapter(story, "mem-2", raid).endingId, "secret");
    const ifBobKnew = {
      ...raid,
      knowledge: [...(raid.knowledge ?? []), { characterId: "bob", factId: "secret", source: "told" as const }],
    };
    assert.equal(startChapter(story, "mem-2", ifBobKnew).endingId, "tense");
  });

  test("knows avec equals false suit l'ignorance, y compris pour une source", () => {
    const raid = after("raid");
    assert.equal(evaluateCondition({ type: "knows", characterId: "bob", factId: "secret", equals: false }, raid, story), true);
    assert.equal(evaluateCondition({ type: "knows", characterId: "ana", factId: "secret", source: "told", equals: false }, raid, story), true);
    assert.equal(evaluateCondition({ type: "knows", characterId: "ana", factId: "secret", source: "witnessed", equals: false }, raid, story), false);
  });
});

describe("conséquence différée", () => {
  test("un événement du premier chapitre ne change la fin qu'au chapitre suivant", () => {
    assert.equal(after("raid").endingId, null);
    assert.equal(after("raid").status, "playing");
    assert.equal(finish("raid").endingId, "secret");
    assert.equal(finish("confide").endingId, "good");
  });

  test("un effet plus tard dans le même chapitre oriente l'embranchement suivant", () => {
    const n = tale([
      say("setup", "then", { effects: [{ type: "record_event", eventId: "raid" }, { type: "set_variable", variable: "heat", value: 0 }] }),
      say("then", "b", { effects: [{ type: "set_variable", variable: "heat", delta: 5 }] }),
      fork("b", [{ conditions: [{ type: "event_occurred", eventId: "raid" }, { type: "variable", variable: "heat", min: 5 }], next: { endingId: "secret" } }], { endingId: "bad" }),
    ]);
    const early = startChapter(n, "mem-1");
    assert.equal(early.events?.[0], "raid");
    assert.equal(early.variables?.heat, 0);
    assert.equal(early.status, "playing");
    const later = advance(n, early);
    assert.equal(later.variables?.heat, 5);
    assert.equal(later.status, "playing");
    assert.equal(advance(n, later).endingId, "secret");
  });

  test("une conséquence du chapitre 2, née d'un souvenir antérieur, change la fin", () => {
    assert.equal(finish("letter", ["press"]).endingId, "late");
    assert.equal(finish("letter", ["leave"]).endingId, "bad");
    const gate = nextChapter(story, after("letter"), "mem-2");
    assert.equal(availability(story, gate, "press"), "available");
    assert.equal(evaluateCondition({ type: "event_occurred", eventId: "delayed" }, gate, story), false);
  });
});

describe("fins conditionnelles", () => {
  test("la fin n'est atteinte que si variables, événements et connaissance correspondent", () => {
    assert.equal(finish("confide").endingId, "good");
    assert.equal(finish("raid").endingId, "secret");
    assert.equal(finish("silence").endingId, "quiet");
    assert.equal(finish("push").endingId, "tense");
    assert.equal(finish("letter", ["leave"]).endingId, "bad");
    assert.equal(finish("letter", ["press"]).endingId, "late");
  });

  test("il manque une seule condition et la fin exigée n'est pas prise", () => {
    const n = tale([
      fork("b", [{
        conditions: [
          { type: "knows", characterId: "ana", factId: "secret" },
          { type: "event_occurred", eventId: "raid" },
          { type: "variable", variable: "heat", min: 5 },
        ],
        next: { endingId: "secret" },
      }], { endingId: "bad" }),
    ]);
    const full = {
      knowledge: [{ characterId: "ana", factId: "secret", source: "witnessed" as const }],
      events: ["raid"],
      variables: { heat: 5 },
    };
    assert.equal(startChapter(n, "mem-1", full).endingId, "secret");
    assert.equal(startChapter(n, "mem-1", { ...full, knowledge: [] }).endingId, "bad");
    assert.equal(startChapter(n, "mem-1", { ...full, events: [] }).endingId, "bad");
    assert.equal(startChapter(n, "mem-1", { ...full, variables: { heat: 4 } }).endingId, "bad");
  });

  test("une variante de dialogue suit la même exigence de connaissance que la fin", () => {
    assert.equal(lineOf(story, after("confide")), "Ana se souvient.");
    assert.equal(lineOf(story, after("raid")), "Ana se souvient.");
    assert.equal(lineOf(story, after("silence")), "Personne ne sait.");
    assert.equal(firstMatchingVariant(
      (getCurrentNode(story, after("silence")) as DialogueNode).variants,
      after("silence"),
      story,
    ), undefined);
  });
});

describe("combinaisons extrêmes", () => {
  test("plusieurs faits doivent coexister, un seul ne suffit pas", () => {
    const n = tale([
      fork("b", [{
        conditions: [
          { type: "knows", characterId: "ana", factId: "secret" },
          { type: "knows", characterId: "ana", factId: "letter" },
          { type: "knows", characterId: "bob", factId: "rumor" },
        ],
        next: { endingId: "good" },
      }], { endingId: "bad" }),
    ]);
    const knowledge = [
      { characterId: "ana", factId: "secret", source: "witnessed" as const },
      { characterId: "ana", factId: "letter", source: "present" as const },
      { characterId: "bob", factId: "rumor", source: "told" as const },
    ];
    assert.equal(startChapter(n, "mem-1", { knowledge }).endingId, "good");
    assert.equal(startChapter(n, "mem-1", { knowledge: knowledge.slice(0, 2) }).endingId, "bad");
    assert.equal(startChapter(n, "mem-1", { knowledge: [knowledge[0], knowledge[2]] }).endingId, "bad");
  });

  test("les variables restent aux bornes et les conditions lisent min, max et égalité", () => {
    const n = tale([say("d", "e"), end("e")]);
    const state = startChapter(n, "mem-1");
    const overflow = applyEffects(state, [{ type: "set_variable", variable: "heat", delta: 50 }], n);
    const underflow = applyEffects(state, [{ type: "set_variable", variable: "heat", value: -8 }], n);
    assert.equal(overflow.variables?.heat, 5);
    assert.equal(underflow.variables?.heat, 0);
    assert.equal(evaluateCondition({ type: "variable", variable: "heat", min: 5 }, overflow, n), true);
    assert.equal(evaluateCondition({ type: "variable", variable: "heat", max: 4 }, overflow, n), false);
    assert.equal(evaluateCondition({ type: "variable", variable: "heat", equals: 5 }, overflow, n), true);
    assert.equal(evaluateCondition({ type: "variable", variable: "heat", min: 0, max: 0 }, underflow, n), true);
    assert.equal(evaluateCondition({ type: "variable", variable: "heat", min: 1 }, underflow, n), false);
    const ignored = applyEffects(state, [{ type: "set_variable", variable: "open", delta: 1 }], n);
    assert.equal(ignored.variables?.open, false);
    assert.equal(evaluateCondition({ type: "variable", variable: "ghost" }, state, n), false);
  });

  test("any et not composés mêlent faits, événements, variables aux bornes et choix", () => {
    const raid = after("raid");
    const silence = after("silence");
    const confide = after("confide");
    const anySecret = {
      type: "any" as const,
      conditions: [
        { type: "knows" as const, characterId: "bob", factId: "secret" },
        { type: "event_occurred" as const, eventId: "raid" },
        { type: "variable" as const, variable: "heat", min: 5 },
      ],
    };
    const nobodyKnows = { type: "not" as const, condition: anySecret };
    const nested = {
      type: "any" as const,
      conditions: [
        { type: "knows" as const, characterId: "ana", factId: "letter" },
        { type: "not" as const, condition: { type: "any" as const, conditions: [
          { type: "event_occurred" as const, eventId: "raid" },
          { type: "variable" as const, variable: "city", equals: "goma" },
        ] } },
      ],
    };

    assert.equal(evaluateCondition(anySecret, raid, story), true);
    assert.equal(evaluateCondition(nobodyKnows, raid, story), false);
    assert.equal(evaluateCondition(anySecret, silence, story), false);
    assert.equal(evaluateCondition(nobodyKnows, silence, story), true);
    assert.equal(evaluateCondition(nested, silence, story), true);
    assert.equal(evaluateCondition(nested, confide, story), false);
    assert.equal(evaluateCondition(nested, after("letter"), story), true);
    assert.equal(evaluateCondition({ type: "any", conditions: [nobodyKnows, { type: "choice_made", chapterId: "mem-1", nodeId: "c1", choiceId: "confide" }] }, confide, story), true);
    assert.equal(evaluateCondition({ type: "not", condition: { type: "not", condition: { type: "event_occurred", eventId: "confession" } } }, confide, story), true);
  });

  test("un embranchement réel évalue not(any(...)) aux combinaisons extrêmes", () => {
    const n = tale([
      fork("b", [{
        conditions: [{
          type: "not",
          condition: {
            type: "any",
            conditions: [
              { type: "knows", characterId: "bob", factId: "secret" },
              { type: "event_occurred", eventId: "raid" },
              { type: "variable", variable: "heat", min: 5 },
            ],
          },
        }],
        next: { endingId: "good" },
      }], { endingId: "bad" }),
    ]);
    assert.equal(startChapter(n, "mem-1", { variables: { heat: 0 } }).endingId, "good");
    assert.equal(startChapter(n, "mem-1", { variables: { heat: 5 } }).endingId, "bad");
    assert.equal(startChapter(n, "mem-1", { events: ["raid"], variables: { heat: 0 } }).endingId, "bad");
    assert.equal(startChapter(n, "mem-1", {
      knowledge: [{ characterId: "bob", factId: "secret", source: "told" }],
      variables: { heat: 0 },
    }).endingId, "bad");
  });

  test("la première variante gagne même si une variante plus tard coïnciderait aussi", () => {
    const n = tale([{
      id: "d", type: "dialogue", kind: "narration", speakerId: null, text: "repli", next: "e",
      variants: [
        { conditions: [{ type: "knows", characterId: "ana", factId: "secret" }], text: "secret" },
        { conditions: [{ type: "knows", characterId: "ana", factId: "letter" }], text: "lettre" },
        { conditions: [{ type: "any", conditions: [
          { type: "knows", characterId: "ana", factId: "secret" },
          { type: "knows", characterId: "ana", factId: "letter" },
        ] }], text: "l'un ou l'autre" },
      ],
    }, end("e")], {}, { stage: onStage("ana"), effects: [
      { type: "grant_knowledge", factId: "secret", characterId: "ana", source: "witnessed" },
      { type: "grant_knowledge", factId: "letter", characterId: "ana", source: "present" },
    ] });
    assert.equal(lineOf(n, startChapter(n, "mem-1")), "secret");
  });
});
