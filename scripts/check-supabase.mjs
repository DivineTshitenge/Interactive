// Vérifie en lecture seule la configuration du projet Supabase : npm run supabase:check
import { readdirSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "");
const key = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)?.trim();
if (!url || !key) {
  console.error("✗ Renseignez NEXT_PUBLIC_SUPABASE_URL et NEXT_PUBLIC_SUPABASE_ANON_KEY dans .env.local.");
  process.exit(1);
}

let problems = 0;
const report = (ok, good, bad) => {
  if (!ok) problems++;
  console.log(ok ? `✓ ${good}` : `✗ ${bad}`);
};
const get = (path, init) => fetch(url + path, { ...init, headers: { apikey: key, "content-type": "application/json" }, signal: AbortSignal.timeout(15000) });

const auth = await get("/auth/v1/settings").catch(() => null);
if (!auth?.ok) {
  console.error(`✗ Projet Supabase injoignable ou clé refusée${auth ? ` (${auth.status})` : ""}.`);
  process.exit(1);
}
const settings = await auth.json();
console.log("✓ Connexion au projet Supabase");
report(settings.external?.email, "Connexion par e-mail activée", "Activez le fournisseur Email dans Authentication.");
report(!settings.disable_signup, "Inscriptions ouvertes", "Les inscriptions sont désactivées dans Authentication.");
report(settings.external?.anonymous_users, "Connexion anonyme activée", "Activez « Allow anonymous sign-ins » dans Authentication.");
console.log(settings.mailer_autoconfirm ? "• Confirmation par e-mail désactivée" : "• Confirmation par e-mail activée");

// Un visiteur doit recevoir un refus de droits : preuve que la table existe et qu'elle est protégée.
async function checkProtected(label, response) {
  const body = await response.json().catch(() => ({}));
  if (body.code === "42501") return report(true, `${label} en place et fermé aux visiteurs`);
  if (body.code === "PGRST205" || body.code === "PGRST202" || body.code === "42P01") return report(false, "", `${label} introuvable : appliquez les migrations SQL.`);
  report(false, "", `${label} : réponse inattendue (${response.status} ${body.code ?? ""} ${body.message ?? ""})`);
}
for (const table of ["profiles", "story_progress", "story_progress_backups"]) {
  await checkProtected(`Table ${table}`, await get(`/rest/v1/${table}?select=*&limit=1`));
}
await checkProtected(
  "Fonction save_story_progress",
  await get("/rest/v1/rpc/save_story_progress", {
    method: "POST",
    body: JSON.stringify({ p_player_id: null, p_story_id: "check", p_expected_revision: 0, p_write_id: null, p_data: {} }),
  }),
);

// Studio d'administration.
for (const table of ["user_roles", "stories", "story_categories", "characters", "chapters", "admin_activity", "media_assets"]) {
  await checkProtected(`Table ${table}`, await get(`/rest/v1/${table}?select=*&limit=1`));
}
const wardrobe = await get("/rest/v1/wardrobe_items?select=id&limit=1");
report(wardrobe.ok, "Bibliothèque de dressing accessible en lecture", "Table wardrobe_items introuvable : appliquez la migration 20261231070000_studio_visual_novel.sql.");
const looks = await get("/rest/v1/wardrobe_looks?select=id&limit=1");
report(looks.ok, "Looks du dressing accessibles en lecture", "Table wardrobe_looks introuvable : appliquez la migration 20261231083000_wardrobe_looks.sql.");
await checkProtected("Fonction admin_dashboard", await get("/rest/v1/rpc/admin_dashboard", { method: "POST", body: "{}" }));
const catalog = await get("/rest/v1/rpc/get_catalog", { method: "POST", body: "{}" });
report(catalog.ok, "Catalogue public du Studio accessible", "Fonction get_catalog indisponible : appliquez les migrations du Studio (docs/STUDIO.md).");

const root = resolve(import.meta.dirname, "..", "public", "assets");
const sample = readdirSync(root, { recursive: true, withFileTypes: true }).find((e) => e.isFile());
if (sample) {
  const path = relative(root, join(sample.parentPath, sample.name)).split(sep).map(encodeURIComponent).join("/");
  const asset = await get(`/storage/v1/object/public/story-assets/${path}`);
  const text = asset.ok ? "" : await asset.text();
  if (asset.ok) console.log("✓ Illustrations servies par Supabase Storage");
  else if (/bucket not found/i.test(text)) report(false, "", "Bucket story-assets introuvable : appliquez les migrations SQL.");
  else console.log("• Illustrations absentes du bucket : lancez `npm run assets:upload`. En attendant, la copie embarquée est utilisée.");
}

process.exit(problems ? 1 : 0);
