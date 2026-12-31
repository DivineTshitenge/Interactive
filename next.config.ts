import { networkInterfaces } from "node:os";
import type { NextConfig } from "next";

/**
 * BUILD_TARGET=mobile produit un export statique dans `out/`,
 * le format attendu par Capacitor pour l'application Android.
 */
const isMobileBuild = process.env.BUILD_TARGET === "mobile";

/** Refuse de compiler si une clé Supabase privilégiée a été placée dans une variable publique. */
function isSecretSupabaseKey(key: string): boolean {
  if (key.startsWith("sb_secret_")) return true;
  try {
    return JSON.parse(Buffer.from(key.split(".")[1] ?? "", "base64url").toString()).role === "service_role";
  } catch {
    return false;
  }
}

for (const [name, value] of Object.entries(process.env)) {
  if (name.startsWith("NEXT_PUBLIC_") && value && isSecretSupabaseKey(value.trim())) {
    throw new Error(`${name} contient une clé Supabase secrète. Utilisez la clé publique (publishable ou anon) et révoquez la clé exposée.`);
  }
}

/**
 * Adresses de cet ordinateur sur le réseau local, pour tester le serveur
 * de développement depuis un téléphone. Sans cela, Next.js bloque ses
 * ressources de développement et le JavaScript de la page ne démarre pas.
 */
const localNetworkHosts = Object.values(networkInterfaces())
  .flat()
  .flatMap((net) => (net && net.family === "IPv4" && !net.internal ? [net.address] : []));

const nextConfig: NextConfig = {
  ...(isMobileBuild ? { output: "export", trailingSlash: true } : {}),
  allowedDevOrigins: localNetworkHosts,
  images: {
    // Les images sont servies par Supabase Storage ; le même réglage
    // fonctionne sur le web et dans l'export statique mobile.
    unoptimized: true,
  },
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
