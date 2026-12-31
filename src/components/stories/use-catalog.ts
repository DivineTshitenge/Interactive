"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { isMissingFunction, mergeCatalog, resolveStory, type Catalog, type RemoteCatalog, type StoryBundle } from "@/data/catalog";
import { getCatalogSource } from "@/data/supabase/catalog-source";
import { deviceStorage } from "@/services/platform";

const CACHE_KEY = "is:catalog";
const FRESH_MS = 15000;

let remote: RemoteCatalog | null = null;
let fetchedAt = 0;
let pending: Promise<void> | null = null;
let restored = false;
const listeners = new Set<() => void>();

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const emit = (next: RemoteCatalog | null) => {
  if (JSON.stringify(next) === JSON.stringify(remote)) return;
  remote = next;
  listeners.forEach((l) => l());
};

function refreshCatalog() {
  const source = getCatalogSource();
  if (!source) return;
  if (!restored) {
    restored = true;
    try {
      const cached = JSON.parse(deviceStorage.get(CACHE_KEY) ?? "null") as RemoteCatalog | null;
      if (Array.isArray(cached?.stories) && Array.isArray(cached.categories) && Array.isArray(cached.overrides)) emit(cached);
    } catch {
      deviceStorage.remove(CACHE_KEY);
    }
  }
  if (pending || Date.now() - fetchedAt < FRESH_MS) return;
  pending = source
    .catalog()
    .then((data) => {
      fetchedAt = Date.now();
      deviceStorage.set(CACHE_KEY, JSON.stringify(data));
      emit(data);
    })
    .catch(() => undefined)
    .finally(() => {
      pending = null;
    });
}

/** Force le rechargement du catalogue après une publication. */
export function invalidateCatalog() {
  fetchedAt = 0;
}

/** Catalogue embarqué, enrichi dans le navigateur par les publications du Studio. */
export function useCatalog(stories: Catalog["stories"], categories: Catalog["categories"]): Catalog {
  const data = useSyncExternalStore(subscribe, () => remote, () => null);
  useEffect(refreshCatalog, []);
  return useMemo(() => mergeCatalog({ stories, categories }, data), [stories, categories, data]);
}

export type LiveStory = { status: "loading" } | { status: "failed" } | { status: "missing" } | { status: "ready"; bundle: StoryBundle };

const settle = (bundle: StoryBundle | null): LiveStory => (bundle ? { status: "ready", bundle } : { status: "missing" });

/** Version publiée d'une histoire, avec repli sur la copie embarquée. */
export function useLiveStory(slug: string, local: StoryBundle | null, waitForRemote: boolean) {
  const [state, setState] = useState<LiveStory>(() => (local && !waitForRemote ? settle(local) : { status: "loading" }));
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const source = getCatalogSource();
    const load = source ? source.story(slug) : Promise.resolve(null);
    load.then(
      (data) => {
        if (cancelled) return;
        const bundle = resolveStory(local, data);
        setState((prev) => (prev.status === "ready" && prev.bundle === bundle ? prev : settle(bundle)));
      },
      (error) => {
        if (cancelled) return;
        setState(local || isMissingFunction(error) ? settle(local) : { status: "failed" });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [slug, local, attempt]);

  return {
    state,
    retry: () => {
      setState({ status: "loading" });
      setAttempt((a) => a + 1);
    },
  };
}
