import { publicEnv } from "@/config/env";

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

export type SupabaseConfigState =
  | { status: "ready"; config: SupabaseConfig }
  | { status: "missing" }
  | { status: "invalid"; reason: "incomplete" | "url" | "secret_key" };

export function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const part = token.split(".")[1];
  if (!part) return null;
  try {
    const base64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
    const payload: unknown = JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0))));
    return payload && typeof payload === "object" ? (payload as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Vrai pour une clé privilégiée, qui contourne les règles RLS. */
export function isSecretKey(key: string): boolean {
  return key.startsWith("sb_secret_") || decodeJwtPayload(key)?.role === "service_role";
}

export function parseSupabaseConfig(url: string | null, anonKey: string | null): SupabaseConfigState {
  if (!url && !anonKey) return { status: "missing" };
  if (!url || !anonKey) return { status: "invalid", reason: "incomplete" };
  if (isSecretKey(anonKey)) return { status: "invalid", reason: "secret_key" };
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return { status: "invalid", reason: "url" };
  } catch {
    return { status: "invalid", reason: "url" };
  }
  return { status: "ready", config: { url: url.replace(/\/+$/, ""), anonKey } };
}

export const supabaseConfigState = parseSupabaseConfig(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey);

/** Renvoie la configuration Supabase, ou `null` si elle est absente ou invalide. */
export function getSupabaseConfig(): SupabaseConfig | null {
  return supabaseConfigState.status === "ready" ? supabaseConfigState.config : null;
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}
