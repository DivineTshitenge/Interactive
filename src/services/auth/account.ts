import type { Session, SupabaseClient, User } from "@supabase/supabase-js";
import type { Id, IsoDate } from "@/domain/common";
import type { KeyValueStorage } from "@/services/platform";
import { decodeJwtPayload } from "@/services/supabase/config";
import { authFailure, isNetworkError, toAuthFailure, type AuthFailure } from "./errors";

export const PASSWORD_MIN = 8;

export interface Account {
  id: Id;
  email: string | null;
  /** Compte invité créé par connexion anonyme. */
  isAnonymous: boolean;
  /** Adresse en attente de confirmation lors de la conversion d'un invité. */
  pendingEmail: string | null;
  /** L'invité a confirmé son adresse mais n'a pas encore choisi de mot de passe. */
  needsPassword: boolean;
  createdAt: IsoDate | null;
  lastSignInAt: IsoDate | null;
  sessionExpiresAt: IsoDate | null;
}

export type AccountState =
  | { status: "loading"; account: null }
  | { status: "signed_out"; account: null; expired?: boolean }
  /** `offline` : la session existe mais n'a pas pu être renouvelée faute de réseau. */
  | { status: "signed_in"; account: Account; offline: boolean };

export type AuthResult<T = undefined> = { ok: true; value: T } | { ok: false; error: AuthFailure };
export type SignOutScope = "local" | "others" | "global";

export interface AuthCallback {
  type: string | null;
  error: AuthFailure | null;
  tokenHash: string | null;
}

const ok = <T>(value: T): AuthResult<T> => ({ ok: true, value });
const fail = (error: AuthFailure): { ok: false; error: AuthFailure } => ({ ok: false, error });

export function toAccount(user: User, expiresAt?: number): Account {
  const isAnonymous = user.is_anonymous === true;
  return {
    id: user.id,
    email: user.email || null,
    isAnonymous,
    pendingEmail: isAnonymous ? user.new_email || null : null,
    // Simple repère d'affichage, jamais utilisé pour autoriser quoi que ce soit.
    needsPassword: !isAnonymous && user.user_metadata?.password_pending === true,
    createdAt: user.created_at ?? null,
    lastSignInAt: user.last_sign_in_at ?? null,
    sessionExpiresAt: expiresAt ? new Date(expiresAt * 1000).toISOString() : null,
  };
}

/** Lit les paramètres ajoutés par Supabase au retour d'un lien reçu par e-mail. */
export function parseAuthCallback(href: string): AuthCallback | null {
  const url = new URL(href);
  const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
  const get = (k: string) => hash.get(k) ?? url.searchParams.get(k);
  const errorCode = get("error_code") ?? get("error");
  if (errorCode) return { type: get("type"), error: authFailure(errorCode, authFailure("access_denied").message), tokenHash: null };
  const tokenHash = url.searchParams.get("token_hash");
  if (tokenHash || hash.get("access_token")) return { type: get("type"), error: null, tokenHash };
  return null;
}

/** N'accepte qu'un chemin interne, pour éviter les redirections ouvertes. */
export function safeRedirect(target: string | null | undefined, fallback: string): string {
  if (!target || !target.startsWith("/") || target.startsWith("//") || target.includes("\\")) return fallback;
  try {
    const url = new URL(target, "https://app.invalid");
    return url.origin === "https://app.invalid" && !url.pathname.startsWith("//") ? url.pathname + url.search : fallback;
  } catch {
    return fallback;
  }
}

export interface AccountServiceOptions {
  client: SupabaseClient;
  storage: KeyValueStorage;
  storageKey: string;
  /** Origine absolue du site, pour les liens envoyés par e-mail. */
  origin: string;
  paths: { callback: string; newPassword: string };
  /** Met à l'abri les parties d'un invité avant l'abandon de sa session. */
  preserveGuest?: (guestId: Id) => Promise<boolean>;
  discardPreservedGuest?: (guestId: Id) => Promise<void>;
  /** Appelé avant une déconnexion volontaire. */
  beforeSignOut?: (account: Account) => Promise<void>;
  afterSignOut?: (account: Account) => void;
  startupTimeoutMs?: number;
}

export function createAccountService(options: AccountServiceOptions) {
  const { client, storage, storageKey, origin, paths, startupTimeoutMs = 4000 } = options;
  const auth = client.auth;
  const listeners = new Set<() => void>();
  let state: AccountState = { status: "loading", account: null };
  let started: Promise<void> | null = null;
  let callback: AuthCallback | null = null;
  let signingOut = false;

  const set = (next: AccountState) => {
    if (JSON.stringify(next) === JSON.stringify(state)) return;
    state = next;
    listeners.forEach((l) => l());
  };
  const apply = (session: Session | null) => {
    if (session) return set({ status: "signed_in", account: toAccount(session.user, session.expires_at), offline: false });
    if (state.status === "signed_out") return;
    set({ status: "signed_out", account: null, expired: state.status === "signed_in" && !signingOut });
  };

  /** Session conservée par le client Supabase, lisible même sans réseau. */
  function storedSession(): Session | null {
    try {
      const s = JSON.parse(storage.get(storageKey) ?? "null") as Session | null;
      return s?.refresh_token && typeof s.user?.id === "string" ? s : null;
    } catch {
      return null;
    }
  }

  async function readSession() {
    const { data, error } = await auth.getSession();
    if (data.session) return apply(data.session);
    const stored = error && isNetworkError(error) ? storedSession() : null;
    if (stored) return set({ status: "signed_in", account: toAccount(stored.user, stored.expires_at), offline: true });
    apply(null);
  }

  async function run<T>(task: () => Promise<AuthResult<T>>): Promise<AuthResult<T>> {
    try {
      return await task();
    } catch (error) {
      return fail(toAuthFailure(error));
    }
  }

  async function preserve(): Promise<AuthResult<Id | null>> {
    const account = state.account;
    if (!account?.isAnonymous || !options.preserveGuest) return ok(null);
    const saved = await options.preserveGuest(account.id).catch(() => false);
    return saved ? ok(account.id) : fail(authFailure("guest_backup_failed"));
  }

  const callbackUrl = () => origin + paths.callback;

  async function setPassword(password: string, currentPassword?: string): Promise<AuthResult> {
    return run(async () => {
      const { error } = await auth.updateUser({
        password,
        ...(currentPassword ? { current_password: currentPassword } : {}),
        data: { password_pending: false },
      });
      if (error) return fail(toAuthFailure(error));
      await readSession();
      return ok(undefined);
    });
  }

  /** Relit l'utilisateur sur le serveur et renouvelle un jeton encore marqué invité. */
  async function refreshUser(): Promise<AuthResult<Account | null>> {
    return run(async () => {
      const { data, error } = await auth.getUser();
      if (error) {
        if (!isNetworkError(error) && (error.status === 401 || error.status === 403 || error.name === "AuthSessionMissingError")) {
          await auth.signOut({ scope: "local" });
          await readSession();
        }
        return fail(toAuthFailure(error));
      }
      const { data: current } = await auth.getSession();
      const session = current.session;
      if (!session || session.user.id !== data.user.id) return ok(state.account);
      const staleClaim = decodeJwtPayload(session.access_token)?.is_anonymous === true && !data.user.is_anonymous;
      if (staleClaim || session.user.is_anonymous !== data.user.is_anonymous || session.user.new_email !== data.user.new_email) {
        const refreshed = await auth.refreshSession();
        if (refreshed.data.session) {
          apply(refreshed.data.session);
          return ok(state.account);
        }
      }
      set({ status: "signed_in", account: toAccount(data.user, session.expires_at), offline: false });
      return ok(state.account);
    });
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getCallback: () => callback,
    clearCallback: () => {
      callback = null;
    },

    start(href?: string): Promise<void> {
      started ??= (async () => {
        callback = href ? parseAuthCallback(href) : null;
        auth.onAuthStateChange((event, session) => {
          if (event === "PASSWORD_RECOVERY") callback = { type: "recovery", error: null, tokenHash: null };
          if (session) apply(session);
          else if (event === "SIGNED_OUT") apply(null);
        });

        const ready = (async () => {
          const init = await auth.initialize();
          if (init.error && callback && !callback.error) callback = { ...callback, error: toAuthFailure(init.error) };
          if (callback?.tokenHash && callback.type) {
            const { error } = await auth.verifyOtp({ token_hash: callback.tokenHash, type: callback.type });
            callback = { ...callback, tokenHash: null, error: error ? toAuthFailure(error) : null };
          }
          await readSession();
        })().catch(() => apply(null));

        // Sans réseau, le renouvellement peut durer : on reprend la session connue.
        let timer: ReturnType<typeof setTimeout> | undefined;
        await Promise.race([ready, new Promise<void>((r) => (timer = setTimeout(r, startupTimeoutMs)))]);
        clearTimeout(timer);
        if (state.status === "loading") {
          const stored = storedSession();
          if (stored && !callback) set({ status: "signed_in", account: toAccount(stored.user, stored.expires_at), offline: true });
          else await ready;
        }
        if (state.account?.pendingEmail) void refreshUser();
      })();
      return started;
    },

    refreshUser,
    recheck: () => readSession().catch(() => undefined),

    signUp: (email: string, password: string, displayName: string) =>
      run<{ needsConfirmation: boolean }>(async () => {
        // `signUp` créerait un second compte et laisserait la progression de l'invité derrière.
        if (state.account?.isAnonymous) return fail(authFailure("guest_session", "Convertissez votre compte invité pour conserver votre progression."));
        const { data, error } = await auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: callbackUrl(), data: { display_name: displayName.trim() } },
        });
        if (error) return fail(toAuthFailure(error));
        if (data.session) apply(data.session);
        return ok({ needsConfirmation: !data.session });
      }),

    resendConfirmation: (email: string) =>
      run(async () => {
        const { error } = await auth.resend({ type: "signup", email: email.trim(), options: { emailRedirectTo: callbackUrl() } });
        return error ? fail(toAuthFailure(error)) : ok(undefined);
      }),

    signIn: (email: string, password: string) =>
      run(async () => {
        const previous = state.account;
        const kept = await preserve();
        if (!kept.ok) return kept;
        const { data, error } = await auth.signInWithPassword({ email: email.trim(), password });
        if (error) {
          if (kept.value) await options.discardPreservedGuest?.(kept.value);
          return fail(toAuthFailure(error));
        }
        if (previous && kept.value) options.afterSignOut?.(previous);
        apply(data.session);
        return ok(undefined);
      }),

    signInAsGuest: () =>
      run(async () => {
        if (state.account) return ok(undefined);
        const { data, error } = await auth.signInAnonymously();
        if (error) return fail(toAuthFailure(error));
        apply(data.session);
        return ok(undefined);
      }),

    signOut: (scope: SignOutScope = "local") =>
      run(async () => {
        const account = state.account;
        if (scope === "others") {
          const { error } = await auth.signOut({ scope });
          return error ? fail(toAuthFailure(error)) : ok(undefined);
        }
        if (account) await options.beforeSignOut?.(account).catch(() => undefined);
        signingOut = true;
        try {
          const { error } = await auth.signOut({ scope });
          // La déconnexion locale aboutit même si le serveur est injoignable.
          if (error && scope === "global" && storedSession()) return fail(toAuthFailure(error));
          if (account) options.afterSignOut?.(account);
          apply(null);
          return ok(undefined);
        } finally {
          signingOut = false;
        }
      }),

    requestPasswordReset: (email: string) =>
      run(async () => {
        const { error } = await auth.resetPasswordForEmail(email.trim(), { redirectTo: origin + paths.newPassword });
        return error ? fail(toAuthFailure(error)) : ok(undefined);
      }),

    setPassword,

    /**
     * Convertit l'invité en compte permanent en gardant le même identifiant.
     * Si l'adresse doit être confirmée, le mot de passe sera choisi ensuite.
     */
    convertGuest: (email: string) =>
      run<{ needsConfirmation: boolean }>(async () => {
        const guest = state.account;
        if (!guest?.isAnonymous) return fail(authFailure("not_guest"));
        const { data, error } = await auth.updateUser({ email: email.trim(), data: { password_pending: true } }, { emailRedirectTo: callbackUrl() });
        if (error) return fail(toAuthFailure(error));
        if (data.user.is_anonymous) {
          await readSession();
          return ok({ needsConfirmation: true });
        }
        const refreshed = await auth.refreshSession();
        if (refreshed.data.session) apply(refreshed.data.session);
        else await readSession();
        return ok({ needsConfirmation: false });
      }),
  };
}

export type AccountService = ReturnType<typeof createAccountService>;
