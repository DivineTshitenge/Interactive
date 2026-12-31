"use client";

import { useEffect, useState } from "react";
import type { WardrobeCatalog } from "@/data/repositories";
import { listPublicLooks, listPublicWardrobe } from "@/data/supabase/wardrobe-library";
import { getSupabaseClient } from "@/services/supabase/client";

/** Ajoute les articles importés dans le Studio au catalogue embarqué. */
export function useLiveWardrobe(catalog: WardrobeCatalog): WardrobeCatalog {
  const [items, setItems] = useState(catalog.items);
  const [looks, setLooks] = useState(catalog.looks ?? []);
  const [baseAsset, setBaseAsset] = useState(catalog.baseAsset);
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;
    let cancelled = false;
    void Promise.all([listPublicWardrobe(client), listPublicLooks(client)]).then(([extra, remote]) => {
      if (cancelled) return;
      if (extra.length) setItems([...catalog.items, ...extra.filter((item) => !catalog.items.some((known) => known.id === item.id))]);
      if (remote.looks.length) setLooks([...(catalog.looks ?? []), ...remote.looks.filter((look) => !(catalog.looks ?? []).some((known) => known.id === look.id))]);
      if (remote.baseAsset) setBaseAsset(remote.baseAsset);
    });
    return () => {
      cancelled = true;
    };
  }, [catalog]);
  return { bodies: catalog.bodies, items, looks, baseAsset };
}
