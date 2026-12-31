"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { routes } from "@/config/site";
import { getAccountProgress } from "@/data/progress";
import { LOCAL_PLAYER_ID } from "@/data/progress/types";
import { normalizeDisplayName, type StoredProfile } from "@/data/supabase/profile-repository";
import type { PlayerProfile } from "@/domain/player";
import { getAccountService, getProfileRepository } from "@/services/auth";
import type { Account, AccountService, AccountState, AuthResult } from "@/services/auth/account";
import { authFailure } from "@/services/auth/errors";
import { deviceStorage } from "@/services/platform";
import { isSupabaseConfigured } from "@/services/supabase/config";

const LOADING: AccountState = { status: "loading", account: null };
const SIGNED_OUT: AccountState = { status: "signed_out", account: null };
const configured = isSupabaseConfigured();

interface AccountContextValue {
  /** Faux tant que Supabase n'est pas configuré. */
  enabled: boolean;
  state: AccountState;
  account: Account | null;
  service: AccountService | null;
  /** Identifiant des sauvegardes actives, `null` pendant le chargement de la session. */
  playerId: string | null;
  profile: PlayerProfile;
  profileLoaded: boolean;
  rename: (name: string) => Promise<AuthResult>;
}

const noop = () => () => {};
const getServerState = () => (configured ? LOADING : SIGNED_OUT);
const getState = () => getAccountService()?.getState() ?? SIGNED_OUT;
const subscribe = (l: () => void) => getAccountService()?.subscribe(l) ?? noop();
const profileKey = (id: string) => `is:profile:${id}`;

function cachedProfile(id: string): StoredProfile | null {
  try {
    const p = JSON.parse(deviceStorage.get(profileKey(id)) ?? "null") as StoredProfile | null;
    return p?.id === id && typeof p.displayName === "string" ? p : null;
  } catch {
    return null;
  }
}

const AccountContext = createContext<AccountContextValue | null>(null);

export function useAccount() {
  const value = useContext(AccountContext);
  if (!value) throw new Error("AccountProvider manquant");
  return value;
}

export function AccountProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const state = useSyncExternalStore(subscribe, getState, getServerState);
  const [stored, setStored] = useState<{ id: string; profile: StoredProfile | null } | null>(null);
  const account = state.account;
  const accountId = account?.id ?? null;

  useEffect(() => {
    const service = getAccountService();
    if (!service) return;
    const href = window.location.href;
    void service.start(href).then(() => {
      const callback = service.getCallback();
      if (!callback) return;
      const path = window.location.pathname.replace(/\/$/, "");
      const target = callback.type === "recovery" && !callback.error ? routes.newPassword : routes.authCallback;
      if (path !== target) router.replace(target);
      else if (window.location.search || window.location.hash) window.history.replaceState(null, "", window.location.pathname);
    });

    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      const current = service.getState();
      if (current.status !== "signed_in") return;
      if (current.offline) void service.recheck();
      else if (current.account.pendingEmail) void service.refreshUser();
    };
    const onOnline = () => void service.recheck();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
    };
  }, [router]);

  useEffect(() => {
    if (!accountId) return;
    let cancelled = false;
    const cached = cachedProfile(accountId);
    getProfileRepository()
      ?.get(accountId)
      .then((profile) => {
        if (profile) deviceStorage.set(profileKey(accountId), JSON.stringify(profile));
        if (!cancelled) setStored({ id: accountId, profile: profile ?? cached });
      })
      .catch(() => !cancelled && setStored({ id: accountId, profile: cached }));
    return () => {
      cancelled = true;
    };
  }, [accountId]);

  // Nouvelles tentatives d'envoi des sauvegardes en attente.
  useEffect(() => {
    const synced = getAccountProgress()?.synced;
    if (!accountId || !synced) return;
    const retry = () => {
      if (synced.status(accountId).pending.length > 0) void synced.flush(accountId);
    };
    const timer = setInterval(retry, 20000);
    window.addEventListener("online", retry);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", retry);
    };
  }, [accountId]);

  const rename = useCallback(
    async (name: string): Promise<AuthResult> => {
      const repo = getProfileRepository();
      if (!accountId || !repo) return { ok: false, error: authFailure("profile_unavailable") };
      if (!normalizeDisplayName(name)) return { ok: false, error: authFailure("invalid_name") };
      try {
        const profile = await repo.rename(accountId, name);
        deviceStorage.set(profileKey(accountId), JSON.stringify(profile));
        setStored({ id: accountId, profile });
        return { ok: true, value: undefined };
      } catch {
        return { ok: false, error: authFailure("profile_unavailable") };
      }
    },
    [accountId],
  );

  const value = useMemo<AccountContextValue>(() => {
    const loaded = !!account && stored?.id === account.id;
    const data = loaded ? stored.profile : null;
    return {
      enabled: configured,
      state,
      account,
      service: state.status === "loading" ? null : getAccountService(),
      playerId: state.status === "loading" ? null : (account?.id ?? LOCAL_PLAYER_ID),
      profile: account
        ? { id: account.id, displayName: data?.displayName ?? (account.isAnonymous ? "Invité" : "Joueur"), isGuest: account.isAnonymous, createdAt: data?.createdAt }
        : { id: LOCAL_PLAYER_ID, displayName: "Invité", isGuest: true },
      profileLoaded: loaded,
      rename,
    };
  }, [state, account, stored, rename]);

  return <AccountContext value={value}>{children}</AccountContext>;
}
