"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useAccount } from "@/components/providers/account-provider";
import { getProgressRepository } from "@/data/progress";
import { createProgressStore, EMPTY_SNAPSHOT, type ProgressStore } from "@/data/progress/store";
import type { Id } from "@/domain/common";

let active: ProgressStore | null = null;

/** Un seul cache à la fois : changer de compte efface celui du précédent. */
export function getProgressStore(playerId: Id): ProgressStore {
  if (active?.playerId !== playerId) {
    active?.dispose();
    active = createProgressStore(getProgressRepository(playerId), playerId);
  }
  return active;
}

const getServerSnapshot = () => EMPTY_SNAPSHOT;
const noop = () => () => {};

/** Sauvegardes du joueur courant, chargées dans le navigateur. */
export function useProgress() {
  const { playerId } = useAccount();
  const store = playerId ? getProgressStore(playerId) : null;
  const snapshot = useSyncExternalStore(store?.subscribe ?? noop, store?.getSnapshot ?? getServerSnapshot, getServerSnapshot);

  useEffect(() => {
    if (!store) return;
    void store.refreshShared();
    if (store.scope !== "account") return;
    // Récupère ce qui a été joué sur un autre appareil.
    const refresh = () => document.visibilityState === "visible" && void store.refreshShared();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [store]);

  return { ...snapshot, store };
}
