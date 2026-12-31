"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { TextLink } from "@/components/account/auth-card";
import { useAccount } from "@/components/providers/account-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { routes } from "@/config/site";
import { getAccountProgress } from "@/data/progress";
import type { MigrationChoice, MigrationItem, MigrationOutcome } from "@/data/progress/migration";
import type { SaveRecord } from "@/data/progress/types";
import type { Id } from "@/domain/common";
import type { StoryProgress } from "@/engine/progression";
import { cn } from "@/lib/cn";
import { formatDateTime, pluralize } from "@/lib/format";
import { useProgress } from "./use-progress";

export type StoryTitles = Record<Id, string>;

const outcomeMessages: Record<Exclude<MigrationOutcome, "done">, string> = {
  changed: "Une des sauvegardes a changé entre-temps. Vérifiez la comparaison mise à jour.",
  unavailable: "L'opération n'a pas abouti. Vos sauvegardes sont intactes ; vérifiez votre connexion et réessayez.",
};

export function describeProgress(p: StoryProgress): string {
  const parts = [pluralize(p.completedChapterIds.length, "chapitre terminé", "chapitres terminés"), pluralize(p.checkpoint?.history.length ?? 0, "choix", "choix")];
  if (p.endingsReached.length) parts.push(pluralize(p.endingsReached.length, "fin découverte", "fins découvertes"));
  if (p.checkpoint?.status === "story_end") parts.push("partie terminée");
  return parts.join(" · ");
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-3xl border border-ember-400/30 bg-ink-900 p-5 sm:p-6">
      <h2 className="font-display text-xl">{title}</h2>
      {children}
    </section>
  );
}

function Version({ label, record, newer, action, primary, busy, onPick }: { label: string; record: SaveRecord; newer: boolean; action: string; primary?: boolean; busy: boolean; onPick: () => void }) {
  return (
    <div className={cn("flex flex-col gap-3 rounded-2xl border p-4", newer ? "border-ember-400/40 bg-ink-800" : "border-white/10 bg-ink-800/60")}>
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-bold">{label}</p>
        {newer && <Badge tone="accent">Plus récente</Badge>}
      </div>
      <div className="flex-1 text-sm text-cream-300">
        <p>{describeProgress(record.progress)}</p>
        <p className="mt-1 text-xs text-cream-400">Modifiée le {formatDateTime(record.progress.updatedAt)}</p>
      </div>
      <Button variant={primary ? "primary" : "secondary"} disabled={busy} onClick={onPick}>{action}</Button>
    </div>
  );
}

function Compare({ local, remote, localLabel, remoteLabel, busy, onPick }: { local: SaveRecord; remote: SaveRecord; localLabel: string; remoteLabel: string; busy: boolean; onPick: (c: MigrationChoice) => void }) {
  const remoteNewer = Date.parse(remote.progress.updatedAt) >= Date.parse(local.progress.updatedAt);
  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <Version label={localLabel} record={local} newer={!remoteNewer} primary={!remoteNewer} action="Garder celle-ci" busy={busy} onPick={() => onPick("local")} />
      <Version label={remoteLabel} record={remote} newer={remoteNewer} primary={remoteNewer} action="Garder celle-ci" busy={busy} onPick={() => onPick("remote")} />
    </div>
  );
}

const keepNote = "Les fins découvertes des deux versions sont réunies. La version écartée est conservée dans Profil › Copies de sauvegarde.";

/** Conflits de synchronisation et reprise des sauvegardes locales. */
export function SaveSyncPanel({ titles, storyId, onResolved, className }: { titles: StoryTitles; storyId?: Id; onResolved?: () => void; className?: string }) {
  const { account } = useAccount();
  const { store, sync } = useProgress();
  const playerId = account?.id ?? null;
  const [plan, setPlan] = useState<{ id: Id; items: MigrationItem[]; failed: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [dismissed, setDismissed] = useState(false);

  const loadPlan = useCallback(async () => {
    const services = getAccountProgress();
    if (!services || !playerId) return;
    try {
      setPlan({ id: playerId, items: await services.migration.plan(playerId), failed: false });
    } catch {
      setPlan({ id: playerId, items: [], failed: true });
    }
  }, [playerId]);

  useEffect(() => {
    const services = getAccountProgress();
    if (!services || !playerId) return;
    let cancelled = false;
    services.migration.plan(playerId).then(
      (items) => !cancelled && setPlan({ id: playerId, items, failed: false }),
      () => !cancelled && setPlan({ id: playerId, items: [], failed: true }),
    );
    return () => {
      cancelled = true;
    };
  }, [playerId]);

  if (!playerId) return null;
  const services = getAccountProgress();
  if (!services) return null;
  const { migration } = services;
  const inScope = (id: Id) => !storyId || id === storyId;
  const items = plan?.id === playerId && !dismissed ? plan.items.filter((i) => inScope(i.storyId)) : [];
  const conflicts = (sync?.conflicts ?? []).filter((c) => inScope(c.storyId));
  const planFailed = plan?.id === playerId && plan.failed && !dismissed;
  const title = (id: Id) => titles[id] ?? "Histoire inconnue";

  async function perform(tasks: (() => Promise<MigrationOutcome>)[], success: string) {
    setBusy(true);
    setMessage(null);
    let outcome: MigrationOutcome = "done";
    for (const task of tasks) {
      outcome = await task();
      if (outcome !== "done") break;
    }
    await store?.refresh();
    await loadPlan();
    setBusy(false);
    setMessage(outcome === "done" ? { tone: "success", text: success } : { tone: "error", text: outcomeMessages[outcome] });
    if (outcome === "done") onResolved?.();
  }

  const simple = items.filter((i, index) => i.kind !== "conflict" && items.findIndex((o) => o.storyId === i.storyId) === index);
  if (!items.length && !conflicts.length && !message && !planFailed) return null;

  return (
    <div className={cn("flex flex-col gap-4", className)}>
      {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}

      {conflicts.map((c) => (
        <Panel key={c.storyId} title={`Deux versions de « ${title(c.storyId)} »`}>
          <p className="mt-2 text-sm text-cream-300">Cette histoire a avancé sur un autre appareil pendant que vous jouiez ici. {keepNote}</p>
          {c.remote ? (
            <Compare local={c.local} remote={c.remote} localLabel="Sur cet appareil" remoteLabel="Sur votre compte" busy={busy}
              onPick={(keep) => perform([() => migration.resolveConflict(playerId, c.storyId, keep)], "Votre choix a été appliqué.")} />
          ) : (
            <Button className="mt-4" disabled={busy} onClick={() => perform([() => migration.resolveConflict(playerId, c.storyId, "local")], "Sauvegarde envoyée sur votre compte.")}>
              Envoyer la version de cet appareil
            </Button>
          )}
        </Panel>
      ))}

      {planFailed && (
        <Notice>
          Des sauvegardes locales attendent sur cet appareil, mais la comparaison avec votre compte est impossible pour le moment.{" "}
          <button type="button" className="font-semibold text-ember-300 underline" onClick={() => void loadPlan()}>Réessayer</button>
        </Notice>
      )}

      {items.length > 0 && (
        <Panel title="Reprendre vos parties">
          <p className="mt-2 text-sm text-cream-300">
            {items.length > 1 ? `${items.length} sauvegardes trouvées` : "Une sauvegarde a été trouvée"} sur cet appareil. Choisissez ce que vous voulez ajouter à votre compte.
          </p>
          <ul className="mt-4 flex flex-col gap-5">
            {items.map((item) => {
              const source = item.source === "guest" ? "Partie d'invité" : "Sur cet appareil";
              const apply = (choice: MigrationChoice) =>
                perform([() => migration.apply(playerId, item, choice)], choice === "local" && item.kind !== "identical" ? `« ${title(item.storyId)} » a été ajoutée à votre compte.` : `« ${title(item.storyId)} » : sauvegarde du compte conservée.`);
              return (
                <li key={item.key}>
                  <h3 className="font-semibold">{title(item.storyId)}</h3>
                  {item.kind === "conflict" && item.remote ? (
                    <>
                      <p className="mt-1 text-xs text-cream-400">Une autre partie existe sur votre compte. {keepNote}</p>
                      <Compare local={item.local} remote={item.remote} localLabel={source} remoteLabel="Sur votre compte" busy={busy} onPick={apply} />
                    </>
                  ) : (
                    <div className="mt-2 flex flex-col gap-3 rounded-2xl border border-white/10 bg-ink-800/60 p-4 sm:flex-row sm:items-center">
                      <div className="flex-1 text-sm text-cream-300">
                        <p>{item.kind === "identical" ? "Identique à la sauvegarde de votre compte." : describeProgress(item.local.progress)}</p>
                        <p className="mt-1 text-xs text-cream-400">{source} · {formatDateTime(item.local.progress.updatedAt)}</p>
                      </div>
                      <Button variant="secondary" disabled={busy} onClick={() => apply("local")}>{item.kind === "identical" ? "Valider" : "Ajouter à mon compte"}</Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            {simple.length > 1 && (
              <Button disabled={busy} onClick={() => perform(simple.map((i) => () => migration.apply(playerId, i, "local")), "Vos parties ont été ajoutées à votre compte.")}>
                Tout ajouter ({simple.length})
              </Button>
            )}
            <Button variant="ghost" disabled={busy} onClick={() => (onResolved && storyId ? onResolved() : setDismissed(true))}>Plus tard</Button>
          </div>
        </Panel>
      )}
    </div>
  );
}

/** Indique où la progression est enregistrée. */
export function SaveStatusNotice() {
  const { enabled, state, account } = useAccount();
  const { store, sync, failed } = useProgress();
  if (state.status === "loading") return null;
  if (!account) {
    return (
      <Notice>
        Votre progression est enregistrée uniquement dans ce navigateur, sur cet appareil.{" "}
        {enabled && <><TextLink href={routes.signInThen(routes.library)}>Connectez-vous</TextLink> pour la retrouver sur vos autres appareils.</>}
      </Notice>
    );
  }
  if (failed || sync?.offline) {
    const pending = sync?.pending.length ?? 0;
    return (
      <Notice>
        Serveur injoignable. {pending > 0 ? `${pluralize(pending, "sauvegarde")} en attente sur cet appareil ${pending > 1 ? "seront envoyées" : "sera envoyée"} au retour de la connexion.` : failed ? "Vos sauvegardes n'ont pas pu être chargées." : "Vous voyez la dernière copie connue sur cet appareil."}{" "}
        <button type="button" className="font-semibold text-ember-300 underline" onClick={() => void store?.refresh()}>Réessayer</button>
      </Notice>
    );
  }
  if (account.isAnonymous) {
    return <Notice>Compte invité : votre progression est liée à ce navigateur. <TextLink href={routes.signUp}>Sécurisez votre compte</TextLink> pour la garder et la retrouver ailleurs.</Notice>;
  }
  if (account.needsPassword) {
    return <Notice>Il reste une étape : <TextLink href={routes.signUp}>choisissez un mot de passe</TextLink> pour pouvoir vous reconnecter.</Notice>;
  }
  return <Notice>Votre progression est enregistrée sur votre compte et disponible sur tous vos appareils.</Notice>;
}
