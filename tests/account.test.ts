import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { LOCAL_PLAYER_ID } from "@/data/progress/types";
import { advanceProgress, startStory } from "@/engine/progression";
import { parseAuthCallback, safeRedirect } from "@/services/auth/account";
import { createSupabaseResolver } from "@/services/storage/assets";
import { parseSupabaseConfig } from "@/services/supabase/config";
import { makeNarrative } from "./fixtures";
import { createDevice, play, T0, T1 } from "./support/device";
import { createFakeSupabase } from "./support/fake-supabase";
import { accountScenarios } from "./support/scenarios";

const url = "http://supabase.test";
const key = "sb_publishable_test";
const alpha = makeNarrative("alpha");
let server: Awaited<ReturnType<typeof createFakeSupabase>>;
let n = 0;
const email = (label: string) => `${label}${++n}@example.test`;
const device = (reuse?: ReturnType<typeof createDevice>) =>
  createDevice({ url, key, fetch: server.fetch, storage: reuse?.storage, storageKey: reuse?.storageKey });
async function guest() {
  const d = device();
  await d.account.start();
  await d.account.signInAsGuest();
  return d;
}

before(async () => {
  server = await createFakeSupabase();
});
after(() => server.db.close());

describe("comptes et sauvegardes (banc d'essai local)", () => {
  accountScenarios(() => ({ device, email, permanentAccounts: true }));
});

describe("confirmation par e-mail et mot de passe", () => {
  test("inscription puis confirmation", async () => {
    server.control.confirmEmail = true;
    const d = device();
    await d.account.start();
    const r = await d.account.signUp(email("conf"), "motdepasse1", "Junior");
    assert.deepEqual(r, { ok: true, value: { needsConfirmation: true } });
    assert.equal(d.account.getState().status, "signed_out");
    const mail = server.outbox.at(-1)!;
    assert.equal(mail.redirectTo, "https://app.test/auth/confirmation");
    const e = device();
    await e.account.start(`https://app.test/auth/confirmation?token_hash=signup:${mail.userId}&type=signup`);
    assert.equal(e.id(), mail.userId);
    server.control.confirmEmail = false;
  });

  test("conversion d'un invité avec confirmation sur un autre appareil", async () => {
    const d = await guest();
    const id = d.id();
    const p = play(alpha, startStory(alpha, T0), "help");
    await d.remote.save(id, p, 0);
    server.control.confirmEmail = true;
    const address = email("invite");
    assert.deepEqual(await d.account.convertGuest(address), { ok: true, value: { needsConfirmation: true } });
    assert.equal(d.account.getState().account?.pendingEmail, address);
    server.confirm(server.users.get(id)!, "email_change");
    server.control.confirmEmail = false;

    await d.account.refreshUser();
    const account = d.account.getState().account!;
    assert.equal(account.id, id);
    assert.equal(account.isAnonymous, false);
    assert.equal(account.needsPassword, true);
    assert.ok((await d.account.setPassword("motdepasse2")).ok);
    assert.deepEqual((await d.remote.load(id, "alpha"))?.progress, p);
  });

  test("réinitialisation du mot de passe", async () => {
    const d = device();
    await d.account.start();
    const address = email("oubli");
    await d.account.signUp(address, "ancien-mdp", "Fifi");
    await d.account.signOut();
    assert.ok((await d.account.requestPasswordReset(address)).ok);
    const mail = server.outbox.at(-1)!;
    assert.equal(mail.redirectTo, "https://app.test/nouveau-mot-de-passe");
    const e = device();
    await e.account.start(`${mail.redirectTo}?token_hash=recovery:${mail.userId}&type=recovery`);
    assert.equal(e.account.getCallback()?.type, "recovery");
    assert.ok((await e.account.setPassword("nouveau-mdp")).ok);
    assert.ok((await d.account.signIn(address, "nouveau-mdp")).ok);
  });

  test("déconnexion des autres appareils et session expirée", async () => {
    const a = device();
    await a.account.start();
    const address = email("multi");
    await a.account.signUp(address, "motdepasse1", "Fifi");
    const b = device();
    await b.account.start();
    await b.account.signIn(address, "motdepasse1");
    assert.ok((await a.account.signOut("others")).ok);
    assert.equal(a.account.getState().status, "signed_in");
    assert.equal((await b.account.refreshUser()).ok, false);
    assert.deepEqual(b.account.getState(), { status: "signed_out", account: null, expired: true });
  });
});

describe("coupures réseau", () => {
  test("la progression est gardée sur l'appareil puis envoyée au retour du réseau", async () => {
    const d = await guest();
    const id = d.id();
    await d.synced.list(id);
    d.net.offline = true;
    const p1 = advanceProgress(alpha, startStory(alpha, T0), T0);
    const r1 = await d.synced.save(id, p1, 0);
    assert.ok(r1.ok && r1.pending);
    const p2 = play(alpha, p1, "help");
    assert.ok((await d.synced.save(id, p2, r1.record.revision)).ok);
    await d.synced.flush(id);
    assert.deepEqual(d.synced.status(id), { offline: true, pending: ["alpha"], conflicts: [] });

    const reloaded = device(d);
    reloaded.net.offline = true;
    await reloaded.account.start();
    assert.deepEqual((await reloaded.synced.list(id))[0].progress, p2);

    reloaded.net.offline = false;
    await reloaded.synced.list(id);
    assert.deepEqual(reloaded.synced.status(id), { offline: false, pending: [], conflicts: [] });
    assert.deepEqual((await reloaded.remote.load(id, "alpha"))?.progress, p2);
  });

  test("sans copie locale, une panne n'est pas prise pour une absence de sauvegarde", async () => {
    const d = await guest();
    d.net.offline = true;
    await assert.rejects(d.synced.list(d.id()));
  });

  test("une réponse perdue ne crée pas de faux conflit", async () => {
    const d = await guest();
    const id = d.id();
    await d.synced.list(id);
    server.control.dropNextResponse = true;
    const p1 = advanceProgress(alpha, startStory(alpha, T0), T0);
    await d.synced.save(id, p1, 0);
    await d.synced.flush(id);
    const p2 = play(alpha, p1, "help");
    await d.synced.save(id, p2);
    await d.synced.flush(id);
    assert.deepEqual(d.synced.status(id).conflicts, []);
    const saved = await d.remote.load(id, "alpha");
    assert.equal(saved?.revision, 2);
    assert.deepEqual(saved?.progress, p2);
  });

  test("garder la version distante archive la version locale et réunit les fins", async () => {
    const d = await guest();
    const id = d.id();
    const p = advanceProgress(alpha, startStory(alpha, T0), T0);
    await d.remote.save(id, p, 0);
    await d.synced.list(id);
    await d.remote.save(id, play(alpha, p, "help"), 1);
    const mine = play(alpha, p, "leave");
    await d.synced.save(id, mine);
    await d.synced.flush(id);
    assert.equal(await d.migration.resolveConflict(id, "alpha", "remote"), "done");
    assert.deepEqual((await d.remote.load(id, "alpha"))?.progress.endingsReached, ["early"]);
    assert.deepEqual(d.migration.listArchives(id)[0].record.progress, mine);
  });

  test("la déconnexion conserve les modifications non envoyées", async () => {
    const d = await guest();
    const id = d.id();
    await d.synced.list(id);
    d.net.offline = true;
    await d.synced.save(id, startStory(alpha, T0), 0);
    assert.ok((await d.account.signOut()).ok);
    assert.deepEqual(d.synced.status(id).pending, ["alpha"]);
  });
});

describe("migration : cas limites", () => {
  test("un échec ou un changement distant laisse la copie locale intacte", async () => {
    const d = await guest();
    const id = d.id();
    const p = advanceProgress(alpha, startStory(alpha, T0), T0);
    await d.local.save(LOCAL_PLAYER_ID, p);
    await d.remote.save(id, play(alpha, p, "help"), 0);
    const [item] = await d.migration.plan(id);
    d.net.offline = true;
    assert.equal(await d.migration.apply(id, item, "local"), "unavailable");
    d.net.offline = false;
    await d.remote.save(id, { ...play(alpha, p, "betray"), updatedAt: T1 }, 1);
    assert.equal(await d.migration.apply(id, item, "local"), "changed");
    assert.equal(await d.migration.apply(id, item, "remote"), "changed");
    assert.ok(await d.local.load(LOCAL_PLAYER_ID, "alpha"));

    const [fresh] = await d.migration.plan(id);
    assert.equal(await d.migration.apply(id, fresh, "remote"), "done");
    assert.equal((await d.remote.load(id, "alpha"))?.revision, 2);
    assert.deepEqual(d.migration.listArchives(id)[0].record.progress, p);
  });

  test("une sauvegarde identique n'est pas réécrite", async () => {
    const d = await guest();
    const p = play(alpha, startStory(alpha, T0), "help");
    await d.local.save(LOCAL_PLAYER_ID, p);
    await d.remote.save(d.id(), p, 0);
    const [item] = await d.migration.plan(d.id());
    assert.equal(item.kind, "identical");
    assert.equal(await d.migration.apply(d.id(), item, "remote"), "done");
    assert.equal((await d.remote.load(d.id(), "alpha"))?.revision, 1);
  });
});

describe("configuration et sécurité côté client", () => {
  test("les clés secrètes sont refusées", () => {
    const jwt = `x.${Buffer.from(JSON.stringify({ role: "service_role" })).toString("base64url")}.y`;
    assert.deepEqual(parseSupabaseConfig(null, null), { status: "missing" });
    assert.deepEqual(parseSupabaseConfig(url, "sb_secret_abc"), { status: "invalid", reason: "secret_key" });
    assert.deepEqual(parseSupabaseConfig(url, jwt), { status: "invalid", reason: "secret_key" });
    assert.equal(parseSupabaseConfig("pas une url", key).status, "invalid");
    assert.equal(parseSupabaseConfig(url, key).status, "ready");
  });

  test("les illustrations pointent vers Supabase Storage", () => {
    assert.equal(createSupabaseResolver("https://x.supabase.co/").getUrl("stories/a b.svg"), "https://x.supabase.co/storage/v1/object/public/story-assets/stories/a%20b.svg");
  });

  test("retours de lien et redirections", () => {
    assert.equal(parseAuthCallback("https://a.test/x#access_token=t&type=recovery")?.type, "recovery");
    assert.equal(parseAuthCallback("https://a.test/x#error=access_denied&error_code=otp_expired")?.error?.code, "otp_expired");
    assert.equal(parseAuthCallback("https://a.test/#contenu"), null);
    assert.equal(safeRedirect("/lire/abc?chapitre=1", "/"), "/lire/abc?chapitre=1");
    for (const bad of ["https://evil.test", "//evil.test", "/\\evil.test", "/.//evil.test"]) assert.equal(safeRedirect(bad, "/"), "/");
  });
});
