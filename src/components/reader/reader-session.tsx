"use client";

import { useEffect, useState, type ReactNode } from "react";
import { SaveSyncPanel } from "@/components/progress/save-sync";
import { getProgressStore } from "@/components/progress/use-progress";
import { useAccount } from "@/components/providers/account-provider";
import { AssetImage } from "@/components/ui/asset-image";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  getPlaythroughRepository,
  openReaderPlaythrough,
  registerPlaythroughNarrative,
  startReaderPlaythrough,
  type StoryPlaythrough,
} from "@/data/playthroughs";
import { getAccountProgress } from "@/data/progress";
import type { Id } from "@/domain/common";
import { startStory, type PlaySetup, type StoryProgress } from "@/engine/progression";
import { PlayerSetup } from "./player-setup";
import { StoryReader, type StoryReaderProps } from "./story-reader";

type Opening =
  | { kind: "loading" }
  | { kind: "failed" }
  | { kind: "decide" }
  | { kind: "setup" }
  | { kind: "ready"; initial: StoryProgress; revision: number; playthrough: StoryPlaythrough | null; generation: number };

function Frame({ background, busy, children }: { background: string; busy?: boolean; children: ReactNode }) {
  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden bg-ink-900 p-4" aria-busy={busy}>
      <AssetImage asset={background} eager className="opacity-40" />
      <div className="relative w-full max-w-2xl">{children}</div>
    </main>
  );
}

/** Charge la sauvegarde du joueur avant d'ouvrir le lecteur. */
export function ReaderSession(props: StoryReaderProps) {
  const { playerId } = useAccount();
  if (!playerId) return <Loading background={props.fallbackBackground} />;
  // Un changement de compte rouvre l'histoire avec les sauvegardes du nouveau joueur.
  return <PlayerSession key={playerId} {...props} playerId={playerId} />;
}

function Loading({ background }: { background: string }) {
  return (
    <Frame background={background} busy>
      <p className="text-center text-sm text-cream-300">Ouverture de l&apos;histoire…</p>
    </Frame>
  );
}

function PlayerSession(props: StoryReaderProps & { playerId: Id }) {
  const { narrative, playerId, fallbackBackground, exitHref, storyTitle } = props;
  const [opening, setOpening] = useState<Opening>({ kind: "loading" });
  const [attempt, setAttempt] = useState({ n: 0, skipDecision: false });
  const reopen = (skipDecision = false) => {
    setOpening({ kind: "loading" });
    setAttempt((a) => ({ n: a.n + 1, skipDecision }));
  };

  useEffect(() => {
    let cancelled = false;
    registerPlaythroughNarrative(narrative);
    const store = getProgressStore(playerId);
    void (async () => {
      await store.refresh();
      if (cancelled) return;
      const snapshot = store.getSnapshot();
      if (snapshot.failed) return setOpening({ kind: "failed" });

      if (store.scope === "account" && !attempt.skipDecision) {
        const services = getAccountProgress();
        const conflict = snapshot.sync?.conflicts.some((c) => c.storyId === narrative.storyId);
        const plan = conflict ? [] : await services?.migration.plan(playerId).catch(() => []);
        if (cancelled) return;
        if (conflict || plan?.some((i) => i.storyId === narrative.storyId && i.kind !== "identical")) return setOpening({ kind: "decide" });
      }

      const url = new URL(window.location.href);
      const requested = url.searchParams.get("chapitre");
      // Le choix du chapitre ne s'applique qu'une fois : un rechargement reprend la partie.
      if (requested) {
        url.searchParams.delete("chapitre");
        window.history.replaceState(null, "", url);
      }

      const saved = store.find(narrative.storyId);
      const opened = await openReaderPlaythrough({
        narrative,
        playerId,
        playthroughs: getPlaythroughRepository(playerId),
        saved,
        requestedChapterId: requested,
        hasPlayable: props.cast.some((c) => c.isPlayable),
        now: new Date().toISOString(),
      });
      if (cancelled) return;
      if (opened.kind === "failed") return setOpening({ kind: "failed" });
      if (opened.kind === "setup") return setOpening({ kind: "setup" });

      if (opened.playthrough && store.scope === "device") {
        const result = await store.save(opened.progress, opened.revision);
        if (cancelled) return;
        setOpening({
          kind: "ready",
          initial: opened.progress,
          revision: result.ok ? result.record.revision : opened.revision,
          playthrough: opened.playthrough,
          generation: attempt.n,
        });
        return;
      }

      setOpening({
        kind: "ready",
        initial: opened.progress,
        revision: opened.revision,
        playthrough: opened.playthrough,
        generation: attempt.n,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [narrative, playerId, attempt, props.cast]);

  switch (opening.kind) {
    case "loading":
      return <Loading background={fallbackBackground} />;
    case "failed":
      return (
        <Frame background={fallbackBackground}>
          <EmptyState
            icon="refresh"
            title="Sauvegarde indisponible"
            description="Impossible de charger votre progression. Vérifiez votre connexion puis réessayez."
            action={
              <div className="flex flex-col gap-3 sm:flex-row">
                <Button onClick={() => reopen()}>Réessayer</Button>
                <ButtonLink href={exitHref} variant="secondary">Retour à l&apos;histoire</ButtonLink>
              </div>
            }
          />
        </Frame>
      );
    case "decide":
      return (
        <Frame background={fallbackBackground}>
          <SaveSyncPanel titles={{ [narrative.storyId]: storyTitle }} storyId={narrative.storyId} onResolved={() => reopen(true)} />
          <div className="mt-4 text-center"><ButtonLink href={exitHref} variant="ghost">Retour à l&apos;histoire</ButtonLink></div>
        </Frame>
      );
    case "setup":
      return props.catalog ? (
        <PlayerSetup narrative={narrative} cast={props.cast} catalog={props.catalog} background={fallbackBackground} onReady={(setup: PlaySetup) => {
          void (async () => {
            registerPlaythroughNarrative(narrative);
            const store = getProgressStore(playerId);
            const saved = store.find(narrative.storyId);
            const started = await startReaderPlaythrough(getPlaythroughRepository(playerId), playerId, narrative, setup, saved);
            if (started.kind === "failed") {
              setOpening({ kind: "failed" });
              return;
            }
            const result = store.scope === "device" ? await store.save(started.progress, started.revision) : { ok: true as const, record: { revision: started.revision } };
            setOpening({
              kind: "ready",
              initial: started.progress,
              revision: result.ok ? result.record.revision : started.revision,
              playthrough: started.playthrough,
              generation: attempt.n,
            });
          })();
        }} />
      ) : (
        <StoryReader {...props} initial={startStory(narrative, new Date().toISOString())} initialRevision={0} onReload={() => reopen()} />
      );
    case "ready":
      return <StoryReader key={opening.generation} {...props} initial={opening.initial} initialRevision={opening.revision} initialPlaythrough={opening.playthrough} onReload={() => reopen()} />;
  }
}
