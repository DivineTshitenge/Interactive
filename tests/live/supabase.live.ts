/**
 * Essais sur un vrai projet Supabase : npm run test:live
 * Crée des utilisateurs de test. À lancer de préférence sur un projet de développement.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, describe, test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { parseSupabaseConfig } from "@/services/supabase/config";
import { createDevice } from "../support/device";
import { accountScenarios, type ScenarioEnv } from "../support/scenarios";

const config = parseSupabaseConfig(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || null, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() || null);
if (config.status !== "ready") {
  console.error("Renseignez NEXT_PUBLIC_SUPABASE_URL et NEXT_PUBLIC_SUPABASE_ANON_KEY dans .env.local.");
  process.exit(1);
}
const { url, anonKey: key } = config.config;
const domain = process.env.SUPABASE_TEST_EMAIL_DOMAIN?.trim();
const existingEmail = process.env.SUPABASE_TEST_EMAIL?.trim();
const existingPassword = process.env.SUPABASE_TEST_PASSWORD;
let env: ScenarioEnv;

before(async () => {
  const response = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } });
  assert.ok(response.ok, `Projet Supabase injoignable (${response.status})`);
  const settings = (await response.json()) as { mailer_autoconfirm?: boolean; external?: { anonymous_users?: boolean } };
  assert.ok(settings.external?.anonymous_users, "Activez « Allow anonymous sign-ins » dans Supabase.");
  env = {
    device: (reuse) => createDevice({ url, key, storage: reuse?.storage, storageKey: reuse?.storageKey }),
    email: (label) => `is-test-${label}-${randomUUID().slice(0, 8)}@${domain}`,
    permanentAccounts: !!settings.mailer_autoconfirm && !!domain,
    existing: existingEmail && existingPassword ? [{ email: existingEmail, password: existingPassword }] : [],
  };
});

describe("projet Supabase réel", () => {
  accountScenarios(() => env);

  test("un visiteur sans session n'accède à aucune table", async () => {
    const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    for (const table of ["profiles", "story_progress", "story_progress_backups", "user_roles", "stories", "characters", "chapters", "admin_activity", "media_assets"]) {
      const { data, error } = await client.from(table).select("*").limit(1);
      assert.ok(error || data?.length === 0, table);
    }
  });

  test("un joueur ne peut pas envoyer de fichier dans story-assets", async () => {
    const d = env.device();
    await d.account.start();
    assert.ok((await d.account.signInAsGuest()).ok);
    const { error } = await d.client.storage.from("story-assets").upload(`test-${randomUUID()}.png`, new Uint8Array([1]), { contentType: "image/png" });
    assert.ok(error);
  });

  test("un joueur n'accède pas aux données du Studio", async () => {
    const d = env.device();
    await d.account.start();
    assert.ok((await d.account.signInAsGuest()).ok);
    const role = await d.client.rpc("is_admin");
    assert.equal(role.error, null, "Appliquez les migrations du Studio.");
    assert.equal(role.data, false);
    assert.equal((await d.client.rpc("admin_dashboard")).error?.code, "42501");
    assert.deepEqual((await d.client.from("stories").select("id").limit(1)).data, []);
    const { error } = await d.client.storage.from("story-assets").upload(`media/covers/${randomUUID()}.png`, new Uint8Array([1]), { contentType: "image/png" });
    assert.ok(error);
    assert.equal((await d.client.rpc("get_catalog")).error, null);
  });
});
