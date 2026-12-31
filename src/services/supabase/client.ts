import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "./config";

export const AUTH_STORAGE_KEY = "is:auth";

let client: SupabaseClient | null = null;

/**
 * Client Supabase du navigateur. L'application reste compatible avec l'export
 * statique : la session vit côté client et la protection des données repose sur RLS.
 * Renvoie `null` côté serveur ou si Supabase n'est pas configuré.
 */
export function getSupabaseClient(): SupabaseClient | null {
  if (typeof window === "undefined") return null;
  const config = getSupabaseConfig();
  if (!config) return null;
  client ??= createClient(config.url, config.anonKey, {
    auth: {
      storageKey: AUTH_STORAGE_KEY,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      // Les liens reçus par e-mail fonctionnent aussi ouverts sur un autre appareil,
      // avec les modèles d'e-mail par défaut.
      flowType: "implicit",
    },
    // La couche de synchronisation gère elle-même les nouvelles tentatives.
    db: { timeout: 10000, retry: false },
  });
  return client;
}
