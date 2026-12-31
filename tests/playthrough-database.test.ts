import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import type { PGlite } from "@electric-sql/pglite";
import type { StoryNarrative } from "@/engine/narrative/types";
import { makeNarrative } from "./fixtures";
import { asUser, createDatabase } from "./support/fake-supabase";

let db: PGlite;
const alice = randomUUID();
const bob = randomUUID();
const alpha = makeNarrative("alpha");

const q = <T = Record<string, unknown>>(user: string | null, sql: string, params: unknown[] = []) =>
  asUser(db, user, async (tx) => (await tx.query<T>(sql, params)).rows);

async function publish(narrative: StoryNarrative) {
  await db.query("insert into public.stories (id, slug, title) values ($1, $1, $2) on conflict (id) do nothing", [
    narrative.storyId,
    narrative.storyId,
  ]);
  await db.query(
    `insert into public.published_stories (story_id, slug, summary, content, narrative, revision, published_at)
     values ($1, $1, '{}'::jsonb, '{}'::jsonb, $2::jsonb, 1, now())
     on conflict (story_id) do update set narrative = excluded.narrative`,
    [narrative.storyId, JSON.stringify(narrative)],
  );
}

async function createPlay(user: string, story = "alpha") {
  const [row] = await q<{ r: { status: string; playthrough: { id: string } } }>(user, "select public.create_story_playthrough($1) as r", [story]);
  return row.r;
}

async function advance(user: string, id: string, write = randomUUID()) {
  const [row] = await q<{ r: { status: string; reason?: string; playthrough: Record<string, unknown> } }>(
    user,
    "select public.advance_playthrough($1, $2) as r",
    [id, write],
  );
  return row.r;
}

async function applyChoice(user: string, id: string, choice: string, write = randomUUID()) {
  const [row] = await q<{ r: { status: string; reason?: string; playthrough: Record<string, unknown>; choices: unknown[]; variables: unknown[] } }>(
    user,
    "select public.apply_playthrough_choice($1, $2, $3) as r",
    [id, choice, write],
  );
  return row.r;
}

async function continueChapter(user: string, id: string, write = randomUUID()) {
  const [row] = await q<{ r: { status: string; reason?: string; playthrough: Record<string, unknown> } }>(
    user,
    "select public.continue_playthrough($1, $2) as r",
    [id, write],
  );
  return row.r;
}

async function untilChoice(user: string, id: string) {
  let last = await advance(user, id);
  for (let i = 0; i < 20 && last.status === "advanced"; i++) last = await advance(user, id);
  return last;
}

before(async () => {
  db = await createDatabase();
  await db.query("insert into auth.users (id, raw_user_meta_data, is_anonymous) values ($1, $2, false), ($3, $4, false)", [
    alice,
    JSON.stringify({ display_name: "Alice" }),
    bob,
    JSON.stringify({ display_name: "Bob" }),
  ]);
  await publish(alpha);
});
after(() => db.close());

describe("base de données : parties", () => {
  test("création, avance, choix vérifié et miroir dans story_progress", async () => {
    const created = await createPlay(alice);
    assert.equal(created.status, "created");
    const id = created.playthrough.id;
    const atChoice = await untilChoice(alice, id);
    assert.equal(atChoice.status, "rejected");
    assert.equal(atChoice.playthrough.current_node_id, "c1");

    const applied = await applyChoice(alice, id, "help");
    assert.equal(applied.status, "applied");
    assert.equal(applied.playthrough.current_scene_id, "crossroad");
    assert.equal(applied.playthrough.play_status, "chapter_end");
    assert.equal((applied.choices as { option_id: string }[]).at(-1)?.option_id, "help");
    const trust = (applied.variables as { slot: string; key: string; character_id: string; value_number: number }[]).find(
      (v) => v.slot === "relationship" && v.key === "trust" && v.character_id === "ana",
    );
    assert.equal(trust?.value_number, 15);
    const helped = (applied.variables as { slot: string; key: string; value_boolean: boolean }[]).find((v) => v.slot === "flag" && v.key === "helped");
    assert.equal(helped?.value_boolean, true);

    const progress = await q<{ active_playthrough_id: string; current_scene_id: string; checkpoint: { relationships: { ana: { trust: number } } } }>(
      alice,
      "select active_playthrough_id, current_scene_id, checkpoint from story_progress where story_id = 'alpha'",
    );
    assert.equal(progress.length, 1);
    assert.equal(progress[0].active_playthrough_id, id);
    assert.equal(progress[0].checkpoint.relationships.ana.trust, 15);
    assert.equal(progress[0].current_scene_id, "crossroad");
  });

  test("un choix absent du nœud courant ou une variable inventée sont refusés", async () => {
    const created = await createPlay(alice);
    const id = created.playthrough.id;
    await untilChoice(alice, id);
    const before = await q(alice, "select revision, current_node_id from story_playthroughs where id = $1", [id]);
    const rejected = await applyChoice(alice, id, "vault");
    assert.equal(rejected.status, "rejected");
    assert.equal(rejected.reason, "illegal_choice");
    const after = await q(alice, "select revision, current_node_id from story_playthroughs where id = $1", [id]);
    assert.deepEqual(after[0], before[0]);
    assert.equal((await q(alice, "select * from playthrough_choices where playthrough_id = $1", [id])).length, 0);
  });

  test("deux parties du même joueur isolent relations et position, les fins restent sur l'histoire", async () => {
    const first = await createPlay(alice);
    await untilChoice(alice, first.playthrough.id);
    const left = await applyChoice(alice, first.playthrough.id, "leave");
    assert.equal(left.status, "applied");
    assert.equal(left.playthrough.ending_id, "early");

    const second = await createPlay(alice);
    assert.equal(second.playthrough.id === first.playthrough.id, false);
    const archived = await q(alice, "select status, current_node_id from story_playthroughs where id = $1", [first.playthrough.id]);
    assert.equal(archived[0].status, "archived");
    assert.equal(archived[0].current_node_id, null);
    const firstVars = await q(alice, "select value_number from playthrough_variables where playthrough_id = $1 and slot = 'relationship' and key = 'trust'", [
      first.playthrough.id,
    ]);
    assert.equal(firstVars[0].value_number, 5);

    await untilChoice(alice, second.playthrough.id);
    const helped = await applyChoice(alice, second.playthrough.id, "help");
    assert.equal(helped.status, "applied");
    const secondTrust = (helped.variables as { slot: string; key: string; character_id: string; value_number: number }[]).find(
      (v) => v.slot === "relationship" && v.key === "trust",
    );
    assert.equal(secondTrust?.value_number, 15);
    assert.equal(
      (await q(alice, "select value_number from playthrough_variables where playthrough_id = $1 and slot = 'relationship' and key = 'trust'", [first.playthrough.id]))[0]
        .value_number,
      5,
    );

    const progress = await q<{
      active_playthrough_id: string;
      endings_reached: string[];
      checkpoint: { relationships: { ana: { trust: number } }; endingId: string | null };
    }>(alice, "select active_playthrough_id, endings_reached, checkpoint from story_progress where story_id = 'alpha'");
    assert.equal(progress[0].active_playthrough_id, second.playthrough.id);
    assert.deepEqual(progress[0].endings_reached, ["early"]);
    assert.equal(progress[0].checkpoint.relationships.ana.trust, 15);
    assert.equal(progress[0].checkpoint.endingId, null);
  });

  test("le chapitre suivant reprend les conséquences de la partie, pas d'une autre", async () => {
    const created = await createPlay(alice);
    await untilChoice(alice, created.playthrough.id);
    await applyChoice(alice, created.playthrough.id, "help");
    const continued = await continueChapter(alice, created.playthrough.id);
    assert.equal(continued.status, "continued");
    await untilChoice(alice, created.playthrough.id);
    const vault = await applyChoice(alice, created.playthrough.id, "vault");
    assert.equal(vault.status, "applied");
    assert.equal(vault.playthrough.ending_id, "secret");
    assert.equal(vault.playthrough.play_status, "story_end");
  });

  test("isolation RLS et refus visiteur", async () => {
    const created = await createPlay(alice);
    assert.equal((await q(bob, "select id from story_playthroughs")).length, 0);
    assert.equal((await q(bob, "select * from playthrough_variables")).length, 0);
    await assert.rejects(applyChoice(bob, created.playthrough.id, "help"), /playthrough_not_found/);
    await assert.rejects(q(null, "select public.create_story_playthrough('alpha')"), /permission denied|not_authenticated/);
    await assert.rejects(q(alice, "insert into story_playthroughs (player_id, story_id) values ($1, 'alpha')", [alice]), /permission denied/);
    await assert.rejects(q(alice, "insert into playthrough_events (playthrough_id, event_id) values ($1, 'x')", [created.playthrough.id]), /permission denied/);
  });

  test("rejouer le même write_id n'applique pas le choix deux fois", async () => {
    const created = await createPlay(alice);
    await untilChoice(alice, created.playthrough.id);
    const write = randomUUID();
    const first = await applyChoice(alice, created.playthrough.id, "help", write);
    const replay = await applyChoice(alice, created.playthrough.id, "help", write);
    assert.equal(first.status, "applied");
    assert.equal(replay.status, "applied");
    assert.equal(replay.playthrough.revision, first.playthrough.revision);
    assert.equal((await q(alice, "select * from playthrough_choices where playthrough_id = $1", [created.playthrough.id])).length, 1);
  });
});
