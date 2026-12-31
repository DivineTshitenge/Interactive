/**
 * Configuration publique, lisible dans le navigateur.
 * Next.js remplace chaque `process.env.NEXT_PUBLIC_*` à la compilation :
 * les variables doivent donc être écrites en toutes lettres.
 * Aucun secret ne doit apparaître ici.
 */
function optional(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export const publicEnv = {
  supabaseUrl: optional(process.env.NEXT_PUBLIC_SUPABASE_URL),
  // Accepte une clé « publishable » (sb_publishable_…) ou une ancienne clé « anon ».
  // L'ancien nom de variable reste reconnu.
  supabaseAnonKey: optional(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) ?? optional(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
} as const;
