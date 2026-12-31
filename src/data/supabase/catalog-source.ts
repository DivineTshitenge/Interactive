import { createCatalogSource } from "@/data/catalog";
import { getSupabaseClient } from "@/services/supabase/client";

let catalog: ReturnType<typeof createCatalogSource> | null = null;

/** Séparé des services du Studio, que les pages publiques n'ont pas à charger. */
export function getCatalogSource() {
  if (catalog) return catalog;
  const client = getSupabaseClient();
  if (client) catalog = createCatalogSource(client);
  return catalog;
}
