import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { createCatalogSource } from "@/data/catalog";
import { localRepositories } from "@/data/local";
import { createMediaRepository } from "@/data/supabase/media-repository";
import { createStudioRepository, StudioError } from "@/data/supabase/studio-repository";
import { validateNarrative } from "@/engine/narrative/validate";
import { startStory } from "@/engine/progression";
import { checkStudioAccess, createSupabaseAuthService } from "@/services/auth/access";
import { createCharacter, createStory, fromBundledStory, toNarrative, toStory, type StudioStory } from "@/studio/model";
import { addScene, createScript, nodeOrder, sceneOrder } from "@/studio/script";
import { checkPublication } from "@/studio/validation";
import { createDevice, T0 } from "./support/device";
import { asUser, createFakeSupabase } from "./support/fake-supabase";

let server: Awaited<ReturnType<typeof createFakeSupabase>>;
type Device = ReturnType<typeof createDevice>;
let admin: Device, player: Device, visitor: Device, guest: Device;
let repo: ReturnType<typeof createStudioRepository>;

const device = () => createDevice({ url: "http://supabase.test", key: "sb_publishable_test", fetch: server.fetch });
async function account(email: string) {
  const d = device();
  await d.account.start();
  await d.account.signUp(email, "motdepasse-solide", "Testeur");
  return d;
}
const grant = (id: string) => server.db.query("insert into public.user_roles (user_id, role) values ($1, 'admin')", [id]);
const code = (expected: string) => (e: unknown) => e instanceof StudioError && e.code === expected;

function draft(title: string): StudioStory {
  const doc = createStory(title);
  const script = addScene(createScript(doc.id, "ch1")).script;
  for (const s of Object.values(script.scenes)) for (const n of Object.values(s.nodes)) if (n.type === "dialogue") n.text = "Mbote";
  return {
    ...doc, synopsis: "Synopsis", city: "Goma", district: "Himbi", coverAsset: "stories/rumba/cover.svg", categoryIds: ["mystere", "drame"],
    estimatedMinutes: 30, tags: ["nuit"], metadata: { author: "Ana", internalNotes: "privé" },
    characters: [{ ...createCharacter("Ana"), age: 24, personality: "Vive", visuals: { portrait: "p.png" } }],
    chapters: [{ id: "ch1", title: "Un", summary: "", durationMinutes: 8, isAvailable: true, script }, { id: "ch2", title: "Deux", summary: "", durationMinutes: 8, isAvailable: false, script: null }],
  };
}

before(async () => {
  server = await createFakeSupabase();
  admin = await account("admin@example.test");
  player = await account("joueur@example.test");
  visitor = device();
  guest = device();
  await guest.account.start();
  await guest.account.signInAsGuest();
  await grant(admin.id());
  repo = createStudioRepository(admin.client);
});
after(() => server.db.close());

describe("autorisation administrateur", () => {
  test("le rôle est décidé par la base", async () => {
    const access = (d: Device) => checkStudioAccess(createSupabaseAuthService(d.client));
    assert.equal((await access(admin)).granted, true);
    assert.deepEqual(await access(player), { granted: false, reason: "forbidden" });
    assert.deepEqual(await access(visitor), { granted: false, reason: "unauthenticated" });
    await grant(guest.id());
    assert.equal((await guest.client.rpc("is_admin")).data, false);
    await server.db.query("delete from public.user_roles where user_id = $1", [guest.id()]);
  });

  test("un joueur ne peut pas s'attribuer le rôle", async () => {
    await player.client.auth.updateUser({ data: { role: "admin" } });
    assert.ok((await player.client.from("user_roles").insert({ user_id: player.id(), role: "admin" }).select("role")).error);
    assert.deepEqual((await player.client.from("user_roles").select("role")).data, []);
    assert.equal((await player.client.rpc("is_admin")).data, false);
  });

  test("toutes les opérations du Studio sont refusées aux non-administrateurs", async () => {
    const doc = await repo.createStory(draft("Privée"));
    for (const d of [player, visitor, guest]) {
      const r = createStudioRepository(d.client);
      for (const call of [() => r.dashboard(), () => r.listStories(), () => r.getStory(doc.id), () => r.saveStory(doc, 1), () => r.setStatus(doc.id, "published", 1), () => r.deleteStory(doc.id), () => r.importStory(doc, T0), () => createMediaRepository(d.client).usage("x")]) {
        await assert.rejects(call(), code("admin_required"));
      }
      for (const table of ["stories", "characters", "chapters", "story_categories", "admin_activity", "media_assets"]) {
        const { data } = await d.client.from(table).select("*");
        assert.equal(data?.length ?? 0, 0, table);
      }
      await assert.rejects(r.createCategory("Pirate", 1));
      await assert.rejects(r.updateCategory("drame", { label: "X" }));
      await assert.rejects(r.deleteCategory("drame"));
    }
  });

  test("même un administrateur publie uniquement par la fonction dédiée", async () => {
    const doc = await repo.createStory(draft("Garde-fou"));
    await admin.client.from("stories").update({ editorial_status: "published" }).eq("id", doc.id).select("id");
    assert.equal((await repo.getStory(doc.id))!.editorialStatus, "draft");
    assert.ok((await admin.client.from("published_stories").insert({ story_id: doc.id }).select("slug")).error);
    await assert.rejects(asUser(server.db, admin.id(), (tx) => tx.query("select private.publish_story($1)", [doc.id])));
  });
});

describe("cycle de vie d'une histoire", () => {
  test("création, enregistrement, conflit, publication et retrait", async () => {
    const catalog = createCatalogSource(visitor.client);
    let doc = await repo.createStory(draft("Cycle"));
    assert.equal((await catalog.story(doc.slug)).story, null);
    assert.ok(!(await catalog.catalog()).stories.some((s) => s.id === doc.id));

    const saved = await repo.saveStory({ ...doc, title: "Cycle 2" }, doc.revision);
    assert.deepEqual([saved.status, saved.revision], ["saved", 2]);
    assert.equal((await repo.saveStory(doc, 1)).status, "conflict");
    assert.equal(await repo.setStatus(doc.id, "published", 1), null);

    doc = (await repo.setStatus(doc.id, "in_review", 2))!;
    assert.equal(doc.editorialStatus, "in_review");
    assert.equal((await catalog.story(doc.slug)).story, null);

    doc = (await repo.setStatus(doc.id, "published", 2))!;
    const live = await catalog.story(doc.slug);
    assert.deepEqual(live.story, { ...toStory(doc) });
    assert.deepEqual(live.narrative, toNarrative(doc));
    const script = (await repo.getStory(doc.id))!.chapters[0].script!;
    assert.deepEqual(sceneOrder(script), sceneOrder(doc.chapters[0].script!));
    const first = script.scenes[script.startSceneId];
    assert.equal(nodeOrder(first)[0], first.startNodeId);

    // Les modifications restent privées jusqu'à la republication.
    await repo.saveStory({ ...doc, title: "Cycle 3" }, 2);
    assert.equal((await catalog.story(doc.slug)).story!.title, "Cycle 2");
    await assert.rejects(repo.saveStory({ ...doc, slug: "autre" }, 3), code("slug_locked"));
    doc = (await repo.setStatus(doc.id, "published", 3))!;
    assert.equal((await catalog.story(doc.slug)).story!.title, "Cycle 3");

    await player.remote.save(player.id(), startStory(toNarrative(doc), T0), 0);
    const board = await repo.dashboard();
    assert.equal(board.players, 3);
    assert.equal(board.guestPlayers, 1);
    assert.equal(board.playersByStory[doc.id], 1);
    assert.equal(board.activity[0].action, "republished");

    await repo.setStatus(doc.id, "draft", 3);
    assert.equal((await catalog.story(doc.slug)).story, null);
    assert.equal(await repo.deleteStory(doc.id), true);
    assert.ok(await player.remote.load(player.id(), doc.id), "la progression du joueur est conservée");
  });

  test("la base refuse une publication incomplète ou une adresse en double", async () => {
    const doc = await repo.createStory(createStory("Incomplète"));
    await assert.rejects(repo.setStatus(doc.id, "published", 1), code("story_incomplete"));
    await assert.rejects(repo.createStory(createStory("Incomplète")), code("duplicate"));
  });

  test("reprise des histoires embarquées", async () => {
    const catalog = createCatalogSource(visitor.client);
    for (const { slug } of await localRepositories.stories.listStories()) {
      const source = (await localRepositories.stories.getStoryBySlug(slug))!;
      const narrative = await localRepositories.stories.getNarrative(source.id);
      const doc = fromBundledStory(source, narrative);
      assert.equal(await repo.importStory(doc, source.publishedAt), true, slug);
      assert.equal(await repo.importStory(doc, source.publishedAt), false);
      const live = await catalog.story(slug);
      assert.equal(live.overridden, true);
      assert.equal(live.story!.publishedAt, source.publishedAt);
      assert.deepEqual(live.story!.chapters, source.chapters);
      assert.deepEqual(live.story!.characters, source.characters);
      if (narrative) assert.deepEqual(validateNarrative(live.narrative!, source.characters.map((c) => c.id)), []);
      assert.deepEqual(checkPublication((await repo.getStory(source.id))!).filter((i) => i.level === "error"), []);
    }
    await repo.deleteStory("kivu");
    const gone = await catalog.story("les-cendres-du-kivu");
    assert.deepEqual([gone.story, gone.overridden], [null, true]);
    assert.ok((await repo.listStories()).overrides.some((o) => o.id === "kivu"));
  });

  test("gestion des catégories", async () => {
    const c = await repo.createCategory("Science-fiction", 50);
    await repo.updateCategory(c.id, { label: "SF" });
    assert.equal((await repo.listCategories()).at(-1)!.label, "SF");
    await repo.deleteCategory(c.id);
    await assert.rejects(repo.deleteCategory("romance"), code("in_use"));
  });
});

describe("médiathèque", () => {
  const png = () => new File([Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0])], "marche_central.png", { type: "application/octet-stream" });

  test("import, renommage et suppression protégée", async () => {
    const media = createMediaRepository(admin.client);
    const asset = await media.upload(png(), "backgrounds", { width: 800, height: 600 });
    assert.match(asset.path, /^media\/backgrounds\/[a-z0-9]+\.png$/);
    assert.equal(asset.name, "marche central");
    assert.equal(server.files.get(`story-assets/${asset.path}`)!.type, "image/png");
    assert.equal((await media.update(asset.id, { name: "Marché" })).path, asset.path);
    await assert.rejects(media.update(asset.id, { category: "sounds" }), code("invalid"));

    // Le fichier ne peut pas être supprimé tant que sa fiche existe.
    assert.deepEqual((await admin.client.storage.from("story-assets").remove([asset.path])).data, []);

    const doc = await repo.createStory({ ...draft("Décor"), coverAsset: asset.path });
    assert.deepEqual(await media.usage(asset.path), [{ id: doc.id, title: "Décor" }]);
    await assert.rejects(media.remove(asset), code("media_in_use"));
    await repo.deleteStory(doc.id);
    assert.deepEqual(await media.remove(asset), { fileRemoved: true });
    assert.deepEqual(await media.list(), []);
  });

  test("un joueur ne peut rien envoyer, et l'administrateur reste limité à la médiathèque", async () => {
    await assert.rejects(createMediaRepository(player.client).upload(png(), "covers"), code("upload_failed"));
    const bucket = admin.client.storage.from("story-assets");
    assert.ok((await bucket.upload("stories/rumba/cover.svg", png())).error);
    assert.ok((await bucket.upload("media/covers/abcdefgh.svg", png())).error);
  });
});

describe("looks du dressing", () => {
  test("lecture publique et écriture réservée à l'administrateur", async () => {
    const { createWardrobeLibrary, listPublicLooks } = await import("@/data/supabase/wardrobe-library");
    const library = createWardrobeLibrary(admin.client);
    const look = await library.saveLook("Tailleur", "looks/tailleur.png");
    assert.equal(look.asset, "looks/tailleur.png");
    await library.setBaseAsset("looks/base.png");
    const visible = await listPublicLooks(player.client);
    assert.ok(visible.looks.some((item) => item.id === look.id));
    assert.equal(visible.baseAsset, "looks/base.png");
    assert.ok((await player.client.from("wardrobe_looks").insert({ id: "look-interdit", name: "Interdit", asset: "x.png" })).error);
    await library.setLookArchived(look.id, true);
    assert.equal((await listPublicLooks(visitor.client)).looks.find((item) => item.id === look.id)?.archived, true);
  });
});
