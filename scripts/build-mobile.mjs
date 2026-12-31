// Lance un export statique Next.js (dossier out/) pour Capacitor, sous Windows comme sous macOS/Linux.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const nextBin = createRequire(import.meta.url).resolve("next/dist/bin/next");
const result = spawnSync(process.execPath, [nextBin, "build"], {
  stdio: "inherit",
  env: { ...process.env, BUILD_TARGET: "mobile" },
});
process.exit(result.status ?? 1);
