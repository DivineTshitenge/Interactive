import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import type { PGlite } from "@electric-sql/pglite";
import { toProgressPayload } from "@/data/progress/supabase-mapping";
import { startStory, type StoryProgress } from "@/engine/progression";
import { makeNarrative, NOW } from "./fixtures";
import { asUser, createDatabase } from "./support/fake-supabase";

let db: PGlite;
const alice = randomUUID();
const bob = randomUUID();
const guest = randomUUID();
const progress: StoryProgress = { ...startStory(makeNarrative("alpha"), "2026-01-01T00:00:00.000Z"), endingsReached: ["good"] };
const payload = (p: StoryProgress = progress) => toProgressPayload({ formatVersion: 1, playerId: alice, storyId: p.storyId, revision: 1, savedAt: NOW, progress: p });

const q = <T = Record<string, any>>(user: string | null, sql: string, params: unknown[] = []) => // eslint-disable-line @typescript-eslint/no-explicit-any
  asUser(db, user, async (tx) => (await tx.query<T>(sql, params)).rows);

async function save(user: string, expected: number, opts: { player?: string; write?: string; data?: unknown; story?: string; backup?: string } = {}) {
  const [row] = await q(user, "select public.save_story_progress($1, $2, $3, $4, $5, $6) as r", [
    opts.player ?? user, opts.story ?? "alpha", expected, opts.write ?? randomUUID(), JSON.stringify(opts.data ?? payload()), opts.backup ?? null,
  ]);
  return row.r;
}

before(async () => {
  db = await createDatabase();
  await db.query("insert into auth.users (id, raw_user_meta_data, is_anonymous) values ($1, $2, false), ($3, $4, false), ($5, '{}', true)", [
    alice, JSON.stringify({ display_name: "  Alice  " }), bob, JSON.stringify({ display_name: "x" }), guest,
  ]);
});
after(() => db.close());

describe("base de données : profils", () => {
  test("un profil est créé pour chaque utilisateur, même avec un nom invalide", async () => {
    assert.equal((await q(alice, "select display_name from profiles"))[0].display_name, "Alice");
    assert.equal((await q(bob, "select display_name from profiles"))[0].display_name, "Joueur");
    assert.equal((await q(guest, "select display_name from profiles"))[0].display_name, "Invité");
  });

  test("chacun ne lit et ne modifie que son profil", async () => {
    assert.deepEqual((await q(alice, "select id from profiles")).map((r) => r.id), [alice]);
    assert.equal((await q(alice, "update profiles set display_name = 'Alicia' where id = $1 returning id", [alice])).length, 1);
    assert.equal((await q(alice, "update profiles set display_name = 'Pirate' where id = $1 returning id", [bob])).length, 0);
  });

  test("les opérations privilégiées sont refusées", async () => {
    await assert.rejects(q(alice, "update profiles set created_at = now()"), /permission denied/);
    await assert.rejects(q(alice, "insert into profiles (id) values ($1)", [randomUUID()]), /permission denied/);
    await assert.rejects(q(alice, "delete from profiles"), /permission denied/);
    await assert.rejects(q(alice, "update profiles set display_name = 'x'"), /profiles_display_name_length/);
    await assert.rejects(q(null, "select * from profiles"), /permission denied/);
  });
});

describe("base de données : progression", () => {
  test("création puis mise à jour avec contrôle de révision", async () => {
    const first = await save(alice, 0);
    assert.equal(first.status, "saved");
    assert.equal(first.record.revision, 1);
    assert.equal(first.record.current_scene_id, "start");
    assert.deepEqual(first.record.stats, progress.checkpoint!.stats);
    assert.deepEqual(first.record.relationships, progress.checkpoint!.relationships);

    assert.equal((await save(alice, 0)).status, "conflict");
    const write = randomUUID();
    assert.equal((await save(alice, 1, { write })).record.revision, 2);
    const replay = await save(alice, 1, { write });
    assert.equal(replay.status, "saved");
    assert.equal(replay.record.revision, 2);
    const stale = await save(alice, 1);
    assert.equal(stale.status, "conflict");
    assert.equal(stale.record.revision, 2);
  });

  test("une écriture directe ne contourne pas la révision ni les copies dérivées", async () => {
    await assert.rejects(q(alice, "update story_progress set revision = 1"), /stale_revision/);
    await assert.rejects(q(alice, "update story_progress set current_scene_id = 'x'"), /stale_revision/);
    const [row] = await q(alice, `update story_progress set revision = 3, stats = '{"courage": 999}', endings_reached = '{}', saved_at = '2000-01-01', updated_at = '2999-01-01' returning *`);
    assert.deepEqual(row.stats, progress.checkpoint!.stats);
    assert.deepEqual(row.endings_reached, ["good"]);
    assert.ok(new Date(row.saved_at).getFullYear() > 2000);
    assert.ok(new Date(row.updated_at).getFullYear() < 2999);
    await assert.rejects(q(alice, "delete from story_progress"), /permission denied/);
  });

  test("les données mal formées sont rejetées", async () => {
    await assert.rejects(save(alice, 0, { story: "beta" }), /checkpoint_shape/);
    await assert.rejects(save(alice, 0, { story: "../x" }), /story_id_format|checkpoint_shape/);
    await assert.rejects(save(alice, 3, { data: { ...payload(), checkpoint: { storyId: "alpha" } } }), /checkpoint_shape/);
    await assert.rejects(save(alice, 3, { data: {} }), /invalid_payload/);
  });

  test("isolation entre deux joueurs", async () => {
    assert.equal((await q(bob, "select * from story_progress")).length, 0);
    assert.equal((await q(bob, "update story_progress set revision = 4 returning 1")).length, 0);
    await assert.rejects(save(bob, 3, { player: alice }), /player_mismatch/);
    await assert.rejects(q(bob, "insert into story_progress (player_id, story_id) values ($1, 'beta')", [alice]), /row-level security/);
    await assert.rejects(q(alice, "update story_progress set player_id = $1, revision = 4", [bob]), /immutable_key/);
    assert.equal((await save(bob, 0)).record.revision, 1);
    await assert.rejects(q(null, "select * from story_progress"), /permission denied/);
    await assert.rejects(q(null, "select public.save_story_progress($1, 'alpha', 0, $2, '{}')", [alice, randomUUID()]), /permission denied/);
  });

  test("un remplacement volontaire archive l'ancienne version", async () => {
    await save(alice, 3, { backup: "migration" });
    const backups = await q(alice, "select revision, reason, snapshot from story_progress_backups");
    assert.equal(backups.length, 1);
    assert.equal(backups[0].snapshot.revision, 3);
    assert.equal((await q(bob, "select * from story_progress_backups")).length, 0);
    await assert.rejects(q(alice, "delete from story_progress_backups"), /permission denied/);
    await assert.rejects(q(alice, "insert into story_progress_backups (player_id, story_id, revision, reason, snapshot) values ($1, 'a', 1, 'restore', '{}')", [alice]), /permission denied/);
  });

  test("supprimer un utilisateur supprime ses données", async () => {
    await db.query("delete from auth.users where id = $1", [bob]);
    const r = await db.query("select 1 from story_progress where player_id = $1", [bob]);
    assert.equal(r.rows.length, 0);
  });

  test("le bucket des illustrations est créé", async () => {
    const r = await db.query<{ public: boolean }>("select public from storage.buckets where id = 'story-assets'");
    assert.equal(r.rows[0].public, true);
  });
});
