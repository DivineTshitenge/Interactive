import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { samePlaythrough } from "@/data/progress/compare";
import { createProgressStore } from "@/data/progress/store";
import { LOCAL_PLAYER_ID } from "@/data/progress/types";
import { advanceProgress, openStory, startStory } from "@/engine/progression";
import { makeNarrative } from "../fixtures";
import { createDevice, play, T0, T1 } from "./device";

type Device = ReturnType<typeof createDevice>;

export interface ScenarioEnv {
  device: (reuse?: Device) => Device;
  email: (label: string) => string;
  /** Faux si la création de comptes permanents est impossible (confirmation par e-mail). */
  permanentAccounts: boolean;
  /** Comptes permanents existants, utilisés quand l'inscription exige une confirmation. */
  existing?: { email: string; password: string }[];
}

const alpha = makeNarrative("alpha");
const beta = makeNarrative("beta");
const password = `Test-${randomUUID()}`;

/** Scénarios communs au banc d'essai local et à un vrai projet Supabase. */
export function accountScenarios(env: () => ScenarioEnv) {
  let shared: { email: string; password: string } | null = null;
  const ready = async () => {
    const d = env().device();
    await d.account.start();
    return d;
  };
  const guest = async () => {
    const d = await ready();
    const r = await d.account.signInAsGuest();
    assert.ok(r.ok, r.ok ? "" : r.error.code);
    return d;
  };
  const credentials = async () => {
    if (shared) return shared;
    const e = env();
    if (e.existing?.length) return (shared = e.existing[0]);
    const d = await ready();
    const email = e.email("joueur");
    const r = await d.account.signUp(email, password, "Naomie");
    assert.ok(r.ok, r.ok ? "" : r.error.code);
    await d.account.signOut();
    return (shared = { email, password });
  };
  const canLogin = () => env().permanentAccounts || !!env().existing?.length;
  const login = async () => {
    const c = await credentials();
    const d = await ready();
    const r = await d.account.signIn(c.email, c.password);
    assert.ok(r.ok, r.ok ? "" : r.error.code);
    return d;
  };

  test("création d'un compte et de son profil", async (t) => {
    if (!env().permanentAccounts) return t.skip("confirmation par e-mail active");
    const d = await ready();
    const r = await d.account.signUp(env().email("nouveau"), password, "Naomie");
    assert.ok(r.ok);
    assert.equal(r.value.needsConfirmation, false);
    assert.equal(d.account.getState().account?.isAnonymous, false);
    assert.equal((await d.profiles.get(d.id()))?.displayName, "Naomie");
    assert.equal((await d.profiles.rename(d.id(), "Naomie K.")).displayName, "Naomie K.");
  });

  test("connexion, refus d'un mauvais mot de passe et déconnexion", async (t) => {
    if (!canLogin()) return t.skip("aucun compte permanent disponible");
    const c = await credentials();
    const d = await ready();
    const bad = await d.account.signIn(c.email, "mauvais-mot-de-passe");
    assert.equal(!bad.ok && bad.error.code, "invalid_credentials");
    assert.ok((await d.account.signIn(c.email, c.password)).ok);
    assert.equal(d.account.getState().account?.email, c.email);
    assert.ok((await d.account.signOut()).ok);
    assert.equal(d.account.getState().status, "signed_out");
    assert.equal((await d.client.auth.getSession()).data.session, null);
  });

  test("session anonyme", async () => {
    const d = await guest();
    assert.equal(d.account.getState().account?.isAnonymous, true);
    assert.equal((await d.profiles.get(d.id()))?.displayName, "Invité");
  });

  test("conversion d'un invité sans perte de progression", async (t) => {
    if (!env().permanentAccounts) return t.skip("confirmation par e-mail active");
    const d = await guest();
    const id = d.id();
    const p = play(alpha, startStory(alpha, T0), "help", "vault");
    assert.ok((await d.remote.save(id, p, 0)).ok);
    const email = env().email("converti");
    const r = await d.account.convertGuest(email);
    assert.ok(r.ok);
    assert.equal(r.value.needsConfirmation, false);
    assert.equal(d.account.getState().account?.needsPassword, true);
    assert.ok((await d.account.setPassword(password)).ok);
    assert.equal(d.account.getState().account?.isAnonymous, false);
    assert.equal(d.account.getState().account?.needsPassword, false);
    await d.account.signOut();

    const other = await ready();
    assert.ok((await other.account.signIn(email, password)).ok);
    assert.equal(other.id(), id);
    assert.deepEqual((await other.remote.load(id, "alpha"))?.progress, p);
  });

  test("sauvegarde complète et indépendance des histoires", async () => {
    const d = await guest();
    const a = play(alpha, startStory(alpha, T0), "help", "vault");
    const b = play(beta, startStory(beta, T0), "betray");
    const saved = await d.remote.save(d.id(), a, 0);
    assert.ok(saved.ok);
    assert.equal(saved.record.revision, 1);
    assert.ok((await d.remote.save(d.id(), b, 0)).ok);

    const { data } = await d.client.from("story_progress").select("*").eq("story_id", "alpha").single();
    assert.equal(data.current_chapter_id, "alpha-2");
    assert.equal(data.current_scene_id, "vault");
    assert.deepEqual(data.choices, a.checkpoint!.history);
    assert.deepEqual(data.relationships, a.checkpoint!.relationships);
    assert.deepEqual(data.stats, a.checkpoint!.stats);
    assert.deepEqual(data.unlocked_scenes, ["vault"]);
    assert.deepEqual(data.endings_reached, ["secret"]);
    assert.equal(Date.parse(data.updated_at), Date.parse(T0));
    assert.deepEqual((await d.remote.load(d.id(), "beta"))?.progress, b);

    const stale = await d.remote.save(d.id(), a, 0);
    assert.equal(!stale.ok && stale.reason, "conflict");
  });

  test("reprise après rechargement", async () => {
    const d = await guest();
    const p = advanceProgress(alpha, startStory(alpha, T0), T0);
    const store = createProgressStore(d.synced, d.id());
    await store.refresh();
    assert.ok((await store.save(p, 0)).ok);
    await d.synced.flush(d.id());

    const reloaded = env().device(d);
    await reloaded.account.start();
    assert.equal(reloaded.id(), d.id());
    const again = createProgressStore(reloaded.synced, reloaded.id());
    await again.refresh();
    assert.deepEqual(openStory(alpha, again.find("alpha")!.progress, T1), p);
  });

  test("synchronisation sur un autre appareil et refus d'une écriture périmée", async (t) => {
    if (!canLogin()) return t.skip("aucun compte permanent disponible");
    const phone = await login();
    const laptop = await login();
    const id = phone.id();
    const story = makeNarrative(`sync-${randomUUID().slice(0, 8)}`);
    const p1 = advanceProgress(story, startStory(story, T0), T0);
    await phone.synced.list(id);
    await phone.synced.save(id, p1, 0);
    await phone.synced.flush(id);

    const seen = (await laptop.synced.load(id, story.storyId))!;
    assert.deepEqual(seen.progress, p1);

    const p2 = play(story, p1, "help");
    await phone.synced.save(id, p2);
    await phone.synced.flush(id);
    const p3 = play(story, p1, "betray");
    await laptop.synced.save(id, p3, seen.revision);
    await laptop.synced.flush(id);

    assert.deepEqual((await laptop.remote.load(id, story.storyId))?.progress, p2);
    assert.equal(laptop.synced.status(id).conflicts.length, 1);
    assert.equal(await laptop.migration.resolveConflict(id, story.storyId, "local"), "done");
    assert.deepEqual((await phone.remote.load(id, story.storyId))?.progress, p3);
    const backups = (await phone.remote.listBackups(id)).filter((b) => b.storyId === story.storyId);
    assert.ok(samePlaythrough(backups[0].record.progress, p2));

    // La déconnexion d'un appareil laisse l'autre connecté.
    await phone.account.signOut();
    assert.ok((await laptop.account.refreshUser()).ok);
  });

  test("isolation des données entre deux joueurs", async () => {
    const a = await guest();
    const b = await guest();
    const p = startStory(alpha, T0);
    await a.remote.save(a.id(), p, 0);

    assert.deepEqual((await b.client.from("story_progress").select("*")).data, []);
    assert.deepEqual((await b.client.from("profiles").select("*").eq("id", a.id())).data, []);
    const upd = await b.client.from("story_progress").update({ revision: 2 }).eq("player_id", a.id()).select();
    assert.deepEqual(upd.data, []);
    const rpc = await b.client.rpc("save_story_progress", {
      p_player_id: a.id(), p_story_id: "alpha", p_expected_revision: 1, p_write_id: randomUUID(),
      p_data: { completed_chapter_ids: [], endings_reached: [] },
    });
    assert.ok(rpc.error);
    await assert.rejects(b.remote.list(a.id()));
    assert.equal((await a.remote.load(a.id(), "alpha"))?.revision, 1);
  });

  test("migration d'une sauvegarde locale", async () => {
    const d = await guest();
    const id = d.id();
    const mine = play(alpha, startStory(alpha, T0), "help", "vault");
    const mineB = { ...play(beta, startStory(beta, T0), "leave"), updatedAt: T1 };
    const theirsB = play(beta, startStory(beta, T0), "help", "ally");
    await d.local.save(LOCAL_PLAYER_ID, mine);
    await d.local.save(LOCAL_PLAYER_ID, mineB);
    await d.remote.save(id, theirsB, 0);

    const plan = await d.migration.plan(id);
    const a = plan.find((i) => i.storyId === "alpha")!;
    const b = plan.find((i) => i.storyId === "beta")!;
    assert.equal(a.kind, "new");
    assert.equal(b.kind, "conflict");
    assert.equal(b.newer, "local");
    assert.equal((await d.local.list(LOCAL_PLAYER_ID)).length, 2);

    assert.equal(await d.migration.apply(id, a, "local"), "done");
    assert.deepEqual((await d.remote.load(id, "alpha"))?.progress, mine);

    assert.equal(await d.migration.apply(id, b, "local"), "done");
    const merged = (await d.remote.load(id, "beta"))!.progress;
    assert.ok(samePlaythrough(merged, mineB));
    assert.deepEqual([...merged.endingsReached].sort(), ["early", "good"]);
    assert.equal((await d.local.list(LOCAL_PLAYER_ID)).length, 0);
    assert.equal(d.migration.listArchives(id).length, 2);

    const [backup] = await d.remote.listBackups(id);
    assert.ok(samePlaythrough(backup.record.progress, theirsB));
    assert.equal(await d.migration.restore(id, backup.record), "done");
    assert.ok(samePlaythrough((await d.remote.load(id, "beta"))!.progress, theirsB));
  });

  test("un invité qui rejoint un compte existant retrouve ses parties", async (t) => {
    if (!canLogin()) return t.skip("aucun compte permanent disponible");
    const c = await credentials();
    const d = await guest();
    const story = makeNarrative(`guest-${randomUUID().slice(0, 8)}`);
    const p = play(story, startStory(story, T0), "help");
    await d.remote.save(d.id(), p, 0);

    assert.equal((await d.account.signIn(c.email, "mauvais-mot-de-passe")).ok, false);
    assert.equal(d.account.getState().account?.isAnonymous, true);
    assert.ok((await d.account.signIn(c.email, c.password)).ok);
    const item = (await d.migration.plan(d.id())).find((i) => i.storyId === story.storyId)!;
    assert.equal(item.source, "guest");
    assert.equal(await d.migration.apply(d.id(), item, "local"), "done");
    assert.deepEqual((await d.remote.load(d.id(), story.storyId))?.progress, p);
  });
}
