import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { routes } from "@/config/site";
import { mergeCatalog, resolveStory } from "@/data/catalog";
import { localRepositories } from "@/data/local";
import { checkMedia, mediaName, sniffFormat } from "@/data/supabase/media-repository";
import { getCurrentNode } from "@/engine/narrative/engine";
import type { ChapterScript, ChoiceNode, DialogueNode, Scene } from "@/engine/narrative/types";
import { validateNarrative } from "@/engine/narrative/validate";
import { advanceProgress, chooseInProgress } from "@/engine/progression";
import { buildCast, resolveCastVisual } from "@/engine/wardrobe/cast";
import { createAutosave, type SaveOutcome } from "@/studio/autosave";
import { checkDraft, createCharacter, createStory, duplicateStory, fromBundledStory, slugify, toNarrative, toStory, uniqueSlug, type StudioStory } from "@/studio/model";
import { createPreviewStore, startPreview } from "@/studio/preview";
import * as edit from "@/studio/script";
import { checkPreview, checkPublication, previewNarrative } from "@/studio/validation";
import { ask, chapter, end, makeNarrative, NOW, say, scene } from "./fixtures";

const fill = (script: ChapterScript): ChapterScript => {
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

function story(chapters = 1): StudioStory {
  const doc: StudioStory = { ...createStory("Nuit à Limete"), synopsis: "Une nuit.", city: "Kinshasa", coverAsset: "media/covers/abcdefgh.png", categoryIds: ["drame"], tagline: "Accroche" };
  doc.chapters = Array.from({ length: chapters }, (_, i) => ({ id: `ch${i}`, title: `Ch ${i}`, summary: "", durationMinutes: 5, isAvailable: true, script: fill(edit.createScript(doc.id, `ch${i}`)) }));
  return doc;
}

const errorsOf = (doc: StudioStory) => checkPublication(doc).filter((i) => i.level === "error");
const valid = (script: ChapterScript) => validateNarrative({ storyId: script.storyId, schemaVersion: 2, stats: [], relationshipStats: [], endings: [], chapters: [script] });
const text = (s: Scene) => {
  const out: string[] = [];
  let n = s.nodes[s.startNodeId];
  while (n?.type === "dialogue" && out.length < 20) {
    out.push(n.text);
    n = typeof n.next === "string" ? s.nodes[n.next] : (undefined as never);
  }
  return out;
};

describe("modèle du Studio", () => {
  test("adresses lisibles et uniques", () => {
    assert.equal(slugify("  L'Héritage des Mukendi ! "), "l-heritage-des-mukendi");
    assert.equal(uniqueSlug("Kin", ["kin", "kin-2"]), "kin-3");
    assert.match(createStory("???").id, /^[a-z0-9][a-z0-9_-]{0,63}$/);
  });

  test("toutes les histoires embarquées restent valides après reprise", async () => {
    for (const { slug } of await localRepositories.stories.listStories()) {
      const source = (await localRepositories.stories.getStoryBySlug(slug))!;
      const narrative = await localRepositories.stories.getNarrative(source.id);
      const doc = fromBundledStory(source, narrative);
      assert.deepEqual(checkDraft(doc), [], slug);
      assert.deepEqual(errorsOf(doc), [], slug);
      assert.deepEqual(toStory(doc).chapters, source.chapters);
      if (narrative) assert.deepEqual(toNarrative(doc).chapters.map((c) => c.chapterId), narrative.chapters.map((c) => c.chapterId));
    }
  });

  test("la duplication crée un brouillon indépendant", () => {
    const source = { ...story(), editorialStatus: "published" as const, revision: 4, publishedRevision: 4, publishedAt: NOW };
    const copy = duplicateStory(source, [source.slug]);
    assert.notEqual(copy.id, source.id);
    assert.notEqual(copy.slug, source.slug);
    assert.equal(copy.editorialStatus, "draft");
    assert.equal(copy.publishedAt, null);
    assert.equal(copy.chapters[0].script!.storyId, copy.id);
    copy.chapters[0].title = "Autre";
    assert.equal(source.chapters[0].title, "Ch 0");
  });

  test("les notes internes ne sortent pas du Studio", () => {
    const doc = { ...story(), metadata: { author: "Ana", internalNotes: "secret" } };
    assert.deepEqual(toStory(doc).metadata, { author: "Ana" });
  });

  test("contrôles d'enregistrement et de publication", () => {
    assert.equal(checkDraft({ ...story(), title: " ", slug: "A B" }).length, 2);
    assert.equal(checkDraft(story(), ["nuit-a-limete"]).length, 1);
    assert.deepEqual(errorsOf(story()), []);
    assert.ok(errorsOf(createStory("Vide")).length >= 5);
    const gap = story(2);
    gap.chapters[0].isAvailable = false;
    assert.equal(errorsOf(gap).length, 1);
    const orphan = story();
    orphan.rules.endings = [{ id: "f", title: "Fin", text: "", kind: "good" }];
    assert.match(errorsOf(orphan)[0].message, /Aucun chemin ne mène à la fin « Fin »/);
    const broken = story();
    const s = Object.values(broken.chapters[0].script!.scenes)[0];
    (s.nodes[s.startNodeId] as DialogueNode).next = "absent";
    assert.equal(errorsOf(broken)[0].sceneId, s.id);
  });
});

describe("édition du scénario", () => {
  test("les scènes ajoutées s'enchaînent et suivent le nouvel ordre", () => {
    let script = edit.createScript("x", "c");
    const a = script.startSceneId;
    const second = edit.addScene(script);
    const third = edit.addScene(second.script);
    script = third.script;
    assert.deepEqual(valid(script), []);
    assert.ok(edit.isLinear(script));
    const moved = edit.moveScene(script, 2, 0);
    assert.deepEqual(moved.sceneOrder, [third.sceneId, a, second.sceneId]);
    assert.equal(moved.startSceneId, third.sceneId);
    assert.ok(edit.isLinear(moved));
    assert.deepEqual(valid(moved), []);
    assert.equal(edit.unreachableNodes(moved).size, 0);
  });

  test("dans un chapitre à embranchements, réordonner ne touche pas aux liens", () => {
    const script = chapter("x", "c", [scene("a", [ask("q", [{ id: "1", label: "1", next: { sceneId: "b" } }, { id: "2", label: "2", next: { sceneId: "d" } }])]), scene("b", [end("e")]), scene("d", [end("f")])]);
    const moved = edit.moveScene(script, 1, 2);
    assert.deepEqual(moved.sceneOrder, ["a", "d", "b"]);
    assert.deepEqual(moved.scenes, script.scenes);
  });

  test("supprimer une scène referme les liens", () => {
    const { script, sceneId } = edit.addScene(edit.createScript("x", "c"));
    assert.equal(edit.findUsages([script], { kind: "scene", id: sceneId }).length, 1);
    assert.deepEqual(valid(edit.removeScene(script, sceneId)), []);
    const withoutFirst = edit.removeScene(script, script.startSceneId);
    assert.equal(withoutFirst.startSceneId, sceneId);
  });

  test("insérer, déplacer et supprimer des nœuds", () => {
    let s = scene("s", [say("a", "b"), say("b", "c"), say("c", "z"), end("z")]);
    s = edit.moveNode(s, 0, 2);
    assert.deepEqual(text(s), ["b", "c", "a"]);
    s = edit.removeNode(s, "c");
    assert.deepEqual(text(s), ["b", "a"]);
    s = edit.removeNode(s, "b");
    assert.equal(s.startNodeId, "a");
    const added = edit.insertNode(s, "dialogue");
    assert.deepEqual(added.scene.nodeOrder, ["a", added.nodeId, "z"]);
    assert.equal(edit.exitOf(added.scene.nodes.a), added.nodeId);
    const choice = edit.insertNode(added.scene, "choice", "a");
    assert.ok((choice.scene.nodes[choice.nodeId] as ChoiceNode).choices.every((c) => c.next === added.nodeId));
    const afterEnd = edit.insertNode(edit.removeNode(s, "a"), "end", "z");
    assert.deepEqual(valid(chapter("x", "c", [choice.scene])), []);
    assert.deepEqual(valid(chapter("x", "c", [afterEnd.scene])), []);
    const onlyEnd = edit.insertNode(scene("s", [end("z")]), "dialogue", "z");
    assert.equal(onlyEnd.scene.startNodeId, onlyEnd.nodeId);
  });

  test("l'ordre survit au tri des clés par jsonb", () => {
    const script = edit.withOrder(makeNarrative().chapters[0]);
    const reversed = { ...script, scenes: Object.fromEntries(Object.entries(script.scenes).reverse()) };
    assert.deepEqual(edit.sceneOrder(reversed), ["start", "crossroad"]);
  });

  test("repérage des références", () => {
    const { chapters } = makeNarrative();
    assert.deepEqual(edit.collectFlags(chapters), ["helped"]);
    assert.deepEqual(edit.collectPaths(chapters), ["alliance"]);
    assert.equal(edit.reachedEndings(chapters).size, 4);
    assert.deepEqual(edit.findUsages(chapters, { kind: "stat", id: "courage" }).map((s) => s.id), ["start", "gate", "pit"]);
    assert.equal(edit.findUsages(chapters, { kind: "ending", id: "early" }).length, 1);
  });
});

describe("enregistrement automatique", () => {
  const setup = (save: (d: StudioStory, r: number) => Promise<SaveOutcome>) =>
    createAutosave({ initial: { ...story(), revision: 1 }, save, validate: (d) => checkDraft(d), describeError: () => "hors ligne", delayMs: 5, retryMs: 100000 });
  const wait = () => new Promise((r) => setTimeout(r, 40));

  test("regroupe les modifications et enchaîne les révisions", async () => {
    const calls: [string, number][] = [];
    const auto = setup(async (d, r) => {
      calls.push([d.title, r]);
      if (calls.length === 1) auto.update((x) => ({ ...x, title: "C" }));
      return { status: "saved", revision: r + 1, updatedAt: NOW };
    });
    auto.update((d) => ({ ...d, title: "A" }));
    auto.update((d) => ({ ...d, title: "B" }));
    await wait();
    assert.deepEqual(calls, [["B", 1], ["C", 2]]);
    assert.equal(auto.getState().status, "saved");
    assert.equal(auto.getState().doc.revision, 3);
  });

  test("attend une saisie valide et réessaie après une erreur", async () => {
    let fail = true;
    const auto = setup(async (_, r) => {
      if (fail) throw new Error("x");
      return { status: "saved", revision: r + 1, updatedAt: NOW };
    });
    auto.update((d) => ({ ...d, title: "" }));
    assert.equal(await auto.flush(), false);
    assert.equal(auto.getState().status, "invalid");
    auto.update((d) => ({ ...d, title: "Ok" }));
    assert.equal(await auto.flush(), false);
    assert.equal(auto.getState().status, "error");
    fail = false;
    assert.equal(await auto.flush(), true);
    auto.dispose();
  });

  test("un conflit suspend l'enregistrement", async () => {
    const auto = setup(async (_, r) => (r === 5 ? { status: "saved", revision: 6, updatedAt: NOW } : { status: "conflict", revision: 5 }));
    auto.update((d) => ({ ...d, title: "A" }));
    await auto.flush();
    auto.update((d) => ({ ...d, title: "B" }));
    assert.equal(auto.getState().status, "conflict");
    assert.equal(await auto.overwrite(5), true);
  });
});

describe("prévisualisation", () => {
  test("démarre au chapitre choisi avec les conséquences fournies", () => {
    const n = makeNarrative();
    const p = startPreview(n, NOW, "alpha-2", { relationships: { ana: { trust: 20 } } });
    assert.equal(p.currentChapterId, "alpha-2");
    assert.equal(getCurrentNode(n, p.checkpoint!)!.id, "warm");
    assert.deepEqual(p.completedChapterIds, ["alpha-1"]);
    assert.equal(startPreview(n, NOW).currentChapterId, "alpha-1");
  });

  test("un chapitre non jouable et une fin en chantier peuvent être testés", () => {
    const doc = story(2);
    doc.chapters[1].isAvailable = false;
    doc.rules.endings = [{ id: "later", title: "Plus tard", text: "", kind: "good" }];
    const n = previewNarrative(doc, "ch1");
    assert.equal(n.chapters.length, 2);
    assert.deepEqual(checkPreview(doc, n), []);
  });

  test("un autre chapitre inachevé ne bloque pas l'aperçu d'un chapitre", () => {
    const doc = story(3);
    doc.chapters[2].script = edit.createScript(doc.id, "ch2");
    assert.ok(checkPreview(doc, previewNarrative(doc)).some((i) => i.level === "error"));
    const n = previewNarrative(doc, "ch1");
    assert.deepEqual(n.chapters.map((c) => c.chapterId), ["ch0", "ch1"]);
    assert.deepEqual(checkPreview(doc, n, "ch1"), []);
    assert.ok(checkPreview(doc, previewNarrative(doc, "ch2"), "ch2").some((i) => i.chapterId === "ch2"));
  });

  test("la progression d'aperçu reste isolée en mémoire", async () => {
    const n = makeNarrative();
    const store = createPreviewStore();
    let p = advanceProgress(n, startPreview(n, NOW), NOW);
    p = chooseInProgress(n, p, "help", NOW);
    assert.ok((await store.save(p, 0)).ok);
    const other = createPreviewStore();
    await other.refresh();
    assert.equal(other.getSnapshot().records.length, 0);
  });
});

describe("personnages, médias et catalogue", () => {
  test("expression, pose et tenue du dressing", async () => {
    const catalog = await localRepositories.wardrobe.getCatalog();
    const appearance = await localRepositories.wardrobe.getDefaultAppearance();
    const c = toStory({ ...story(), characters: [{ ...createCharacter("Ana"), appearance: { ...appearance, customLayers: [{ depth: "clothing_outer", asset: "media/clothing/x.png" }] }, visuals: { expressions: [{ id: "joie", label: "Joie", asset: "e.png" }], poses: [{ id: "assis", label: "Assis", asset: "p.png" }] } }] }).characters;
    const [m] = buildCast(c, catalog);
    assert.ok(m.layers.some((l) => l.asset === "media/clothing/x.png"));
    assert.deepEqual(resolveCastVisual(m, { expression: "joie", pose: "assis" }), { kind: "image", asset: "e.png" });
    assert.deepEqual(resolveCastVisual(m, { pose: "assis" }), { kind: "image", asset: "p.png" });
    assert.equal(resolveCastVisual(m, { expression: "inconnue" })?.kind, "layers");
    assert.equal(resolveCastVisual({ id: "a", name: "a", layers: [] }, {}), null);
    assert.equal(catalog.looks?.length, 4);
    assert.equal(catalog.baseAsset, "looks/base.png");
    const dressed = toStory({ ...story(), characters: [{ ...createCharacter("Ana"), appearance: { ...appearance, lookId: "look-tailleur" } }] }).characters;
    const [look] = buildCast(dressed, catalog);
    assert.deepEqual(resolveCastVisual(look, {}), { kind: "image", asset: "looks/tailleur.png" });
    assert.deepEqual(resolveCastVisual({ ...look, expressions: [{ id: "joie", label: "Joie", asset: "e.png" }] }, { expression: "joie" }), { kind: "image", asset: "e.png" });
  });

  test("formats de médias reconnus par leur contenu", () => {
    const bytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]);
    assert.equal(sniffFormat(png)?.mime, "image/png");
    assert.equal(sniffFormat(bytes("RIFF0000WEBP"))?.ext, "webp");
    assert.equal(sniffFormat(bytes("ID3\u0004"))?.mime, "audio/mpeg");
    assert.equal(sniffFormat(bytes("<svg xmlns='x'>"), "a.png"), null);
    assert.throws(() => checkMedia({ name: "a.png", size: 10 }, png, "sounds"));
    assert.throws(() => checkMedia({ name: "a.png", size: 30 * 1024 * 1024 }, png, "covers"));
    assert.equal(mediaName("marche_central.png"), "marche central");
  });

  test("fusion du catalogue", async () => {
    const local = { stories: await localRepositories.stories.listStories(), categories: await localRepositories.stories.listCategories() };
    assert.equal(mergeCatalog(local, null), local);
    const [first, second] = local.stories;
    const merged = mergeCatalog(local, { stories: [{ ...first, title: "Modifié" }, { ...first, id: "new", slug: "new" }], categories: local.categories, overrides: [first.id, second.id] });
    assert.equal(merged.stories.length, local.stories.length);
    assert.equal(merged.stories.find((s) => s.id === first.id)!.title, "Modifié");
    assert.ok(!merged.stories.some((s) => s.id === second.id));
    const bundle = { story: (await localRepositories.stories.getStoryBySlug(first.slug))!, narrative: null, categories: [] };
    assert.equal(resolveStory(bundle, null), bundle);
    assert.equal(resolveStory(bundle, { story: null, narrative: null, overridden: true, categories: [] }), null);
  });

  test("les histoires embarquées gardent leurs adresses", async () => {
    for (const { slug } of await localRepositories.stories.listStories()) {
      assert.equal(routes.story(slug), `/histoires/${slug}`);
      assert.equal(routes.reader(slug), `/lire/${slug}`);
    }
    assert.equal(routes.story("nouvelle"), "/histoire?slug=nouvelle");
    assert.equal(routes.chapter("nouvelle", "c1"), "/lecture?slug=nouvelle&chapitre=c1");
  });
});
