"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { PlayerStatsGrid } from "@/components/progress/player-progress";
import { describeProgress, SaveSyncPanel, type StoryTitles } from "@/components/progress/save-sync";
import { useProgress } from "@/components/progress/use-progress";
import { useAccount } from "@/components/providers/account-provider";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, FormMessage } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Section } from "@/components/ui/section";
import { routes } from "@/config/site";
import { getAccountProgress } from "@/data/progress";
import type { SaveRecord } from "@/data/progress/types";
import { DISPLAY_NAME_MAX, DISPLAY_NAME_MIN } from "@/data/supabase/profile-repository";
import type { Id } from "@/domain/common";
import { formatDate, formatDateTime, pluralize } from "@/lib/format";
import type { SignOutScope } from "@/services/auth/account";
import { unavailableMessage } from "./auth-card";
import { GuestButton, PasswordForm } from "./auth-forms";
import { formValues, useAction } from "./use-action";

function Card({ children }: { children: ReactNode }) {
  return <div className="rounded-3xl border border-white/5 bg-ink-900 p-5 sm:p-6">{children}</div>;
}

export function ProfileAccount({ titles }: { titles: StoryTitles }) {
  const { enabled, state, account, profile } = useAccount();
  const loading = state.status === "loading";

  return (
    <>
      <div className="kuba-pattern flex flex-col gap-5 rounded-3xl border border-white/10 bg-ink-900 p-6 sm:flex-row sm:items-center">
        <span className="bg-ember grid size-20 shrink-0 place-items-center rounded-full font-display text-3xl text-ink-950">
          {account && !account.isAnonymous ? [...profile.displayName][0]?.toUpperCase() : <Icon name="user" className="size-9" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-display text-2xl break-words">{loading ? "…" : profile.displayName}</h2>
            {!loading && !account && <Badge>Non connecté</Badge>}
            {account?.isAnonymous && <Badge tone="soon">Compte invité</Badge>}
          </div>
          <p className="mt-1 text-sm break-words text-cream-300">
            {loading
              ? "Chargement de votre session…"
              : !enabled
                ? unavailableMessage
                : !account
                  ? state.status === "signed_out" && state.expired
                    ? "Votre session a expiré. Reconnectez-vous pour retrouver vos parties."
                    : "Connectez-vous pour retrouver vos histoires sur tous vos appareils."
                  : account.isAnonymous
                    ? "Ce compte invité est lié à ce navigateur. Ajoutez une adresse e-mail pour ne pas perdre votre progression."
                    : account.email}
          </p>
          {profile.createdAt && <p className="mt-1 text-xs text-cream-400">Membre depuis le {formatDate(profile.createdAt)}</p>}
        </div>
        {!loading && !enabled && <Button variant="secondary" disabled>Se connecter · bientôt</Button>}
        {!loading && enabled && !account && (
          <div className="flex flex-col gap-2">
            <ButtonLink href={routes.signIn}>Se connecter</ButtonLink>
            <ButtonLink href={routes.signUp} variant="secondary">Créer un compte</ButtonLink>
            <GuestButton />
          </div>
        )}
        {account?.isAnonymous && <ButtonLink href={routes.signUp}>{account.pendingEmail ? "Finaliser mon compte" : "Sécuriser mon compte"}</ButtonLink>}
        {account?.needsPassword && <ButtonLink href={routes.signUp}>Choisir un mot de passe</ButtonLink>}
      </div>

      <SaveSyncPanel titles={titles} className="mt-6" />

      <Section title="Statistiques" description={account ? "Calculées à partir des parties de votre compte." : "Calculées à partir de vos parties en cours sur cet appareil."} className="mt-10 md:mt-12">
        <PlayerStatsGrid />
      </Section>

      {account && (
        <div key={account.id}>
          <Section title="Compte" className="mt-10 md:mt-12">
            <div className="flex flex-col gap-4">
              <RenameCard />
              {!account.isAnonymous && !account.needsPassword && <PasswordCard />}
            </div>
          </Section>
          <Section title="Sessions" className="mt-10 md:mt-12">
            <SessionsCard />
          </Section>
          <BackupsSection playerId={account.id} titles={titles} />
        </div>
      )}
    </>
  );
}

function RenameCard() {
  const { profile, profileLoaded, rename } = useAccount();
  const action = useAction();
  const [saved, setSaved] = useState(false);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    const { name } = formValues(e);
    setSaved(false);
    void action.run(() => rename(name), () => setSaved(true));
  };
  return (
    <Card>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field key={`${profileLoaded}${profile.displayName}`} className="flex-1" label="Nom de joueur" name="name" defaultValue={profile.displayName} required minLength={DISPLAY_NAME_MIN} maxLength={DISPLAY_NAME_MAX} disabled={!profileLoaded} />
          <Button type="submit" variant="secondary" disabled={action.busy || !profileLoaded}>Enregistrer</Button>
        </div>
        {saved && <FormMessage tone="success">Nom mis à jour.</FormMessage>}
        {action.error && <FormMessage>{action.error.message}</FormMessage>}
      </form>
    </Card>
  );
}

function PasswordCard() {
  const [mode, setMode] = useState<"closed" | "open" | "done">("closed");
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-semibold">Mot de passe</p>
        <Button variant="secondary" aria-expanded={mode === "open"} onClick={() => setMode(mode === "open" ? "closed" : "open")}>
          {mode === "open" ? "Annuler" : "Modifier"}
        </Button>
      </div>
      {mode === "open" && <div className="mt-4 max-w-md"><PasswordForm askCurrent onDone={() => setMode("done")} /></div>}
      {mode === "done" && <div className="mt-4"><FormMessage tone="success">Votre mot de passe a été modifié.</FormMessage></div>}
    </Card>
  );
}

function SessionsCard() {
  const { account, service, state } = useAccount();
  const { sync } = useProgress();
  const action = useAction();
  const [confirm, setConfirm] = useState<SignOutScope | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  if (!account || !service) return null;
  const unsynced = (sync?.pending.length ?? 0) + (sync?.conflicts.length ?? 0);

  const signOut = (scope: SignOutScope) => {
    setNotice(null);
    void action.run(() => service.signOut(scope), () => {
      setConfirm(null);
      if (scope === "others") setNotice("Vos autres appareils ont été déconnectés. Cela peut prendre jusqu'à une heure pour s'appliquer partout.");
    });
  };
  const ask = (scope: SignOutScope) => (scope === "local" && !account.isAnonymous && unsynced === 0 ? signOut(scope) : setConfirm(scope));

  const warnings: Record<SignOutScope, string> = {
    local: account.isAnonymous
      ? "Quitter ce compte invité vous fera perdre définitivement l'accès à sa progression."
      : `${pluralize(unsynced, "sauvegarde")} pas encore ${unsynced > 1 ? "envoyées restent" : "envoyée reste"} sur cet appareil jusqu'à votre prochaine connexion ici.`,
    others: "Tous vos autres appareils seront déconnectés.",
    global: "Vous serez déconnecté de tous vos appareils, y compris celui-ci.",
  };

  return (
    <Card>
      <dl className="grid gap-3 text-sm sm:grid-cols-3">
        <div><dt className="text-cream-400">Cet appareil</dt><dd className="mt-0.5 font-semibold">{state.status === "signed_in" && state.offline ? "Connecté (hors ligne)" : "Connecté"}</dd></div>
        {account.lastSignInAt && <div><dt className="text-cream-400">Dernière connexion</dt><dd className="mt-0.5 font-semibold">{formatDateTime(account.lastSignInAt)}</dd></div>}
        {account.sessionExpiresAt && <div><dt className="text-cream-400">Renouvellement automatique</dt><dd className="mt-0.5 font-semibold">Avant {new Date(account.sessionExpiresAt).toLocaleTimeString("fr-FR", { timeStyle: "short" })}</dd></div>}
      </dl>
      <div className="mt-5 flex flex-col gap-3">
        {confirm ? (
          <>
            <p className="text-sm text-cream-100">{warnings[confirm]}</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button disabled={action.busy} onClick={() => signOut(confirm)}>Confirmer</Button>
              <Button variant="ghost" disabled={action.busy} onClick={() => setConfirm(null)}>Annuler</Button>
            </div>
          </>
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <Button variant="secondary" disabled={action.busy} onClick={() => ask("local")}>{account.isAnonymous ? "Quitter le compte invité" : "Se déconnecter"}</Button>
            {!account.isAnonymous && (
              <>
                <Button variant="ghost" onClick={() => ask("others")}>Déconnecter les autres appareils</Button>
                <Button variant="ghost" onClick={() => ask("global")}>Déconnecter tous les appareils</Button>
              </>
            )}
          </div>
        )}
        {notice && <FormMessage tone="success">{notice}</FormMessage>}
        {action.error && <FormMessage>{action.error.message}</FormMessage>}
      </div>
    </Card>
  );
}

interface Copy {
  key: string;
  label: string;
  date: string;
  record: SaveRecord;
}

const remoteLabels = { migration: "Remplacée lors d'une reprise", conflict: "Remplacée après un conflit", restore: "Remplacée par une restauration" };
const localLabels = { device: "Ancienne partie de cet appareil", guest: "Ancienne partie d'invité", conflict: "Version écartée de cet appareil" };

function BackupsSection({ playerId, titles }: { playerId: Id; titles: StoryTitles }) {
  const { store, records } = useProgress();
  const [copies, setCopies] = useState<Copy[]>([]);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const signature = records.map((r) => `${r.storyId}:${r.revision}`).join();

  useEffect(() => {
    const services = getAccountProgress();
    if (!services) return;
    let cancelled = false;
    const local: Copy[] = services.migration.listArchives(playerId).map((a) => ({ key: a.id, label: localLabels[a.origin], date: a.archivedAt, record: a.record }));
    services.remote
      .listBackups(playerId)
      .catch(() => [])
      .then((remote) => {
        if (cancelled) return;
        const all = [...local, ...remote.map((b) => ({ key: `r${b.id}`, label: remoteLabels[b.reason], date: b.createdAt, record: b.record }))];
        setCopies(all.sort((a, b) => Date.parse(b.date) - Date.parse(a.date)));
      });
    return () => {
      cancelled = true;
    };
  }, [playerId, signature]);

  if (copies.length === 0) return null;

  async function restore(copy: Copy) {
    const services = getAccountProgress();
    if (!services) return;
    setBusy(true);
    const outcome = await services.migration.restore(playerId, copy.record);
    await store?.refresh();
    setBusy(false);
    setConfirm(null);
    setMessage(outcome === "done" ? { tone: "success", text: "Sauvegarde restaurée." } : { tone: "error", text: "La restauration n'a pas abouti. Réessayez." });
  }

  return (
    <Section title="Copies de sauvegarde" description="Versions mises de côté lors d'une reprise ou d'un conflit." className="mt-10 md:mt-12">
      {message && <div className="mb-4"><FormMessage tone={message.tone}>{message.text}</FormMessage></div>}
      <ul className="divide-y divide-white/5 rounded-3xl border border-white/5 bg-ink-900">
        {copies.map((copy) => (
          <li key={copy.key} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center">
            <div className="flex-1">
              <p className="font-semibold">{titles[copy.record.storyId] ?? "Histoire inconnue"}</p>
              <p className="mt-0.5 text-sm text-cream-300">{describeProgress(copy.record.progress)}</p>
              <p className="mt-0.5 text-xs text-cream-400">{copy.label} · {formatDateTime(copy.date)}</p>
              {confirm === copy.key && <p className="mt-2 text-sm text-gold-300">Cette copie remplacera votre partie actuelle, qui sera elle-même conservée.</p>}
            </div>
            {confirm === copy.key ? (
              <div className="flex gap-2">
                <Button disabled={busy} onClick={() => restore(copy)}>Confirmer</Button>
                <Button variant="ghost" disabled={busy} onClick={() => setConfirm(null)}>Annuler</Button>
              </div>
            ) : (
              <Button variant="secondary" disabled={busy} onClick={() => { setMessage(null); setConfirm(copy.key); }}>Restaurer</Button>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}
