// Envoie les illustrations de public/assets vers le bucket Supabase Storage « story-assets ».
// Opération privilégiée : à lancer uniquement sur votre ordinateur.
//   npm run assets:upload
import { readdirSync, readFileSync } from "node:fs";
import { extname, join, relative, resolve, sep } from "node:path";
import { createClient } from "@supabase/supabase-js";

const BUCKET = "story-assets";
const TYPES = { ".svg": "image/svg+xml", ".webp": "image/webp", ".avif": "image/avif", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg" };

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const secret = process.env.SUPABASE_SECRET_KEY?.trim();
if (!url || !secret) {
  console.error("Renseignez NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SECRET_KEY (dans .env.local ou dans le terminal).");
  process.exit(1);
}

const root = resolve(import.meta.dirname, "..", "public", "assets");
const files = readdirSync(root, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && TYPES[extname(entry.name).toLowerCase()])
  .map((entry) => join(entry.parentPath, entry.name));

const storage = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } }).storage.from(BUCKET);
let failures = 0;
for (const file of files) {
  const key = relative(root, file).split(sep).join("/");
  const { error } = await storage.upload(key, readFileSync(file), {
    contentType: TYPES[extname(file).toLowerCase()],
    cacheControl: "3600",
    upsert: true,
  });
  if (error) {
    failures++;
    console.error(`Échec ${key} : ${error.message}`);
    if (failures >= 3 && failures === files.indexOf(file) + 1) process.exit(1);
  }
}
console.log(`${files.length - failures}/${files.length} fichiers envoyés vers « ${BUCKET} ».`);
process.exit(failures ? 1 : 0);
