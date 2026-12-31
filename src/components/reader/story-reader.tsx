"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRef, useState, useSyncExternalStore } from "react";
import { getProgressStore } from "@/components/progress/use-progress";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Icon, type IconName } from "@/components/ui/icon";
import { endingKindLabels } from "@/config/labels";
import {
  getPlaythroughRepository,
  hydratePlaythrough,
  playthroughToProgress,
  type PlaythroughResult,
  type StoryPlaythrough,
} from "@/data/playthroughs";
import type { ProgressStore } from "@/data/progress/store";
import type { SaveResult } from "@/data/progress/types";
import type { AssetKey, Id } from "@/domain/common";
import type { ChapterSummary } from "@/domain/story";
import { describeConsequences, listChoices, type ConsequenceEvent } from "@/engine/choices";
import { resolveLine } from "@/engine/dialogue";
import { getCurrentNode, getCurrentScene, getOutcome } from "@/engine/narrative/engine";
import { displayAppearance, displaySprite, interpolateText, needsLookChoice, resolvePlayerName } from "@/engine/narrative/presentation";
import { findScene } from "@/engine/narrative/scenes";
import type { StoryNarrative } from "@/engine/narrative/types";
import type { WardrobeCatalog } from "@/data/repositories";
import { dressCast } from "@/engine/wardrobe/cast";
import {
  advanceProgress,
  chooseInProgress,
  confirmLookInProgress,
  continueToNextChapter,
  getNextChapterId,
  replayChapter,
  startStory,
  type StoryProgress,
} from "@/engine/progression";
import { ChoiceList } from "./choice-list";
import { DialogueBox } from "./dialogue-box";
import { Journal } from "./journal";
import { LookChoice } from "./look-choice";
import { SceneSoundtrack } from "./scene-audio";
import { SceneIntro } from "./scene-intro";
import { StageBackground, StageCharacters, type CastMember } from "./stage";

export interface StoryReaderProps {
  narrative: StoryNarrative;
  chapters: ChapterSummary[];
  cast: CastMember[];
  storyTitle: string;
  fallbackBackground: AssetKey;
  exitHref: string;
  isPreview: boolean;
  catalog?: WardrobeCatalog;
}

interface SessionProps {
  playerId: Id;
  initial: StoryProgress;
  initialRevision: number;
  onReload: () => void;
  /** Partie courante. Absente : reprise d'une sauvegarde antérieure aux parties, ou aperçu. */
  initialPlaythrough?: StoryPlaythrough | null;
  /** Aperçu du Studio : la progression reste dans ce cache éphémère. */
  previewStore?: ProgressStore;
  onPreviewSettings?: () => void;
}

interface Feedback {
  key: number;
  items: { icon: IconName; text: string }[];
}

const now = () => new Date().toISOString();
const signed = (n: number) => (n > 0 ? `+${n}` : `−${Math.abs(n)}`);

export function StoryReader({ narrative, chapters, cast, storyTitle, fallbackBackground, exitHref, isPreview, catalog, playerId, initial, initialRevision, onReload, initialPlaythrough = null, previewStore, onPreviewSettings }: StoryReaderProps & SessionProps) {
  const [store] = useState(() => previewStore ?? getProgressStore(playerId));
  const { sync } = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const [progress, setProgress] = useState(initial);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [journalOpen, setJournalOpen] = useState(false);
  const [saveIssue, setSaveIssue] = useState<"unavailable" | "conflict" | null>(null);
  const [busy, setBusy] = useState(false);
  const [hasPlaythrough, setHasPlaythrough] = useState(() => !!initialPlaythrough && !previewStore);
  // Référence synchrone : deux clics rapprochés ne rejouent pas la même étape.
  const latest = useRef(initial);
  const live = useRef(previewStore ? null : initialPlaythrough);
  // Révision sur laquelle repose cette partie, indépendante des rafraîchissements du cache.
  const revision = useRef(initialRevision);
  const writes = useRef<Promise<unknown>>(Promise.resolve());
  const blocked = useRef(false);
  const [introDone, setIntroDone] = useState<string | null>(null);

  const state = progress.checkpoint!;
  const node = getCurrentNode(narrative, state);
  const scene = getCurrentScene(narrative, state);
  const outcome = getOutcome(narrative, state);
  const playable = cast.find((c) => c.isPlayable);
  const playerName = resolvePlayerName(state, narrative, playable?.name ?? "");
  const choosingLook = !!catalog && needsLookChoice(scene, playable?.id, state);
  const appearances = Object.fromEntries(cast.map((member) => [member.id, displayAppearance(member.id, member.appearance, state, scene)]));
  const dressed = catalog ? dressCast(cast, appearances, catalog) : cast;
  const namedCast = dressed.map((member) => {
    const sprite = displaySprite(member.id, scene);
    const named = member.isPlayable && playerName ? { ...member, name: playerName } : member;
    return sprite ? { ...named, sprite, layers: [] } : named;
  });
  const line = state.status === "playing" && node?.type === "dialogue" ? resolveLine(node, namedCast, playerName) : null;
  const showIntro = !!scene.intro?.asset && introDone !== scene.id && state.status === "playing";
  const chapter = chapters.find((c) => c.id === state.chapterId);
  const nextChapterId = getNextChapterId(narrative, progress);
  const nextChapter = chapters.find((c) => c.id === nextChapterId);
  const isFirstChapter = narrative.chapters[0]?.chapterId === state.chapterId;

  const onAccount = store.scope === "account";
  const diverged = !!sync?.conflicts.some((c) => c.storyId === narrative.storyId);
  const waiting = !!sync?.offline && sync.pending.includes(narrative.storyId);
  const issue = diverged ? "diverged" : (saveIssue ?? (waiting ? "waiting" : null));

  const saveNotice = previewStore
    ? "Aperçu du Studio : cette partie n'est pas enregistrée."
    : issue === "diverged"
      ? "Cette histoire a avancé sur un autre appareil. Vos deux versions sont conservées."
      : issue === "unavailable"
        ? "La sauvegarde est impossible sur cet appareil. Votre progression sera perdue en quittant la page."
        : issue === "conflict"
          ? `Cette histoire a avancé ${onAccount ? "ailleurs" : "dans un autre onglet"}. Reprenez la dernière sauvegarde pour continuer à enregistrer.`
          : issue === "waiting"
            ? "Hors ligne : progression gardée sur cet appareil, envoi au retour de la connexion."
            : onAccount
              ? "Progression enregistrée sur votre compte."
              : "Progression enregistrée uniquement dans ce navigateur, sur cet appareil.";

  function describe(event: ConsequenceEvent): Feedback["items"][number] {
    switch (event.type) {
      case "relationship": {
        const name = namedCast.find((c) => c.id === event.characterId)?.name ?? "Ce personnage";
        return { icon: "heart", text: `${name} · ${event.label} ${signed(event.delta)}` };
      }
      case "stat":
        return { icon: "sparkle", text: `${event.label} ${signed(event.delta)}` };
      case "scene_unlocked":
        return { icon: "unlock", text: `Scène débloquée : ${findScene(narrative, event.sceneId)?.title ?? ""}` };
      case "path_closed":
        return { icon: "lock", text: "Une possibilité s'est fermée" };
    }
  }

  function showFeedback(before: StoryProgress, after: StoryProgress, withFeedback: boolean) {
    const items = withFeedback && before.checkpoint && after.checkpoint ? describeConsequences(before.checkpoint, after.checkpoint, narrative).map(describe) : [];
    setFeedback((f) => (items.length ? { key: (f?.key ?? 0) + 1, items } : null));
  }

  function enqueue(task: () => Promise<void>) {
    writes.current = writes.current
      .then(async () => {
        if (blocked.current) return;
        await task();
      })
      .catch(() => undefined);
  }

  async function saveProgress(after: StoryProgress) {
    const result: SaveResult = await store.save(after, revision.current);
    if (result.ok) {
      revision.current = result.record.revision;
      setSaveIssue(null);
    } else {
      if (result.reason === "conflict") blocked.current = true;
      setSaveIssue(result.reason);
    }
  }

  async function syncLibrary(after: StoryProgress) {
    if (store.scope === "device") {
      await saveProgress(after);
      return;
    }
    setSaveIssue(null);
    void store.refreshShared();
  }

  function applyLive(playthrough: StoryPlaythrough, withFeedback: boolean) {
    const before = latest.current;
    const hydrated = hydratePlaythrough(playthrough, before.checkpoint);
    live.current = hydrated;
    setHasPlaythrough(true);
    const after = playthroughToProgress(hydrated, before.endingsReached, before.checkpoint);
    latest.current = after;
    setProgress(after);
    showFeedback(before, after, withFeedback);
    return after;
  }

  function rejectLive(result: Extract<PlaythroughResult, { ok: false }>) {
    if (result.reason === "archived") {
      blocked.current = true;
      setSaveIssue("conflict");
    } else if (result.reason === "unavailable") {
      setSaveIssue("unavailable");
    }
  }

  function runLive(action: (playthroughId: Id) => Promise<PlaythroughResult>, withFeedback = true) {
    enqueue(async () => {
      const current = live.current;
      if (!current) return;
      setBusy(true);
      try {
        const result = await action(current.id);
        if (!result.ok) {
          rejectLive(result);
          return;
        }
        await syncLibrary(applyLive(result.playthrough, withFeedback));
      } catch {
        setSaveIssue("unavailable");
      } finally {
        setBusy(false);
      }
    });
  }

  function commit(update: (p: StoryProgress) => StoryProgress, withFeedback = true) {
    const before = latest.current;
    const after = update(before);
    if (after === before) return;
    latest.current = after;
    setProgress(after);
    showFeedback(before, after, withFeedback);
    enqueue(async () => {
      await saveProgress(after);
    });
  }

  const restart = () => {
    setJournalOpen(false);
    if (previewStore) {
      commit((p) => startStory(narrative, now(), p), false);
      return;
    }
    enqueue(async () => {
      setBusy(true);
      try {
        const playthroughs = getPlaythroughRepository(playerId);
        const playerName = latest.current.checkpoint?.playerName;
        const result = await playthroughs.create(playerId, narrative.storyId, playerName ? { playerName } : undefined);
        if (!result.ok) {
          rejectLive(result);
          return;
        }
        await syncLibrary(applyLive(result.playthrough, false));
      } catch {
        setSaveIssue("unavailable");
      } finally {
        setBusy(false);
      }
    });
  };

  const runPlaythrough = (action: (playthroughId: Id) => Promise<PlaythroughResult>, withFeedback = true) => {
    if (!previewStore && live.current) runLive(action, withFeedback);
  };

  return (
    <main className="relative h-dvh overflow-hidden">
      <StageBackground asset={state.stage?.background || fallbackBackground} ambiance={scene.ambiance} />
      {state.stage && <StageCharacters stage={state.stage} cast={namedCast} speakerId={line?.speakerId ?? null} />}
      {showIntro && <SceneIntro key={scene.id} scene={scene} onDone={() => setIntroDone(scene.id)} />}
      {choosingLook && !showIntro && catalog && playable && (
        <LookChoice
          catalog={catalog}
          initial={state.outfits?.[playable.id] ?? playable.appearance ?? { bodyId: catalog.bodies[0]?.id ?? "", outfit: {} }}
          characterName={playerName || playable.name}
          onConfirm={(appearance) => commit((p) => confirmLookInProgress(narrative, p, playable.id, appearance, now()), false)}
        />
      )}

      <header className="pt-safe absolute inset-x-0 top-0 z-20">
        <div className="flex items-center gap-3 p-4 md:p-6">
          <Link href={exitHref} aria-label="Quitter la lecture" className="glass grid size-11 shrink-0 place-items-center rounded-full">
            <Icon name="close" />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-display text-lg leading-tight">{storyTitle}</h1>
            <p className="truncate text-xs text-cream-300">
              {isPreview && <span className="text-gold-300 sm:hidden">Démo · </span>}
              {chapter && <span>Ch. {chapter.number}<span className="hidden md:inline"> · {chapter.title}</span> · </span>}
              {scene.title}
              {scene.location && ` · ${scene.location}`}
            </p>
          </div>
          {previewStore && <Badge tone="accent">Aperçu</Badge>}
          {previewStore && <button type="button" onClick={() => commit((p) => {
            const current = p.checkpoint;
            if (!current) return p;
            return { ...p, checkpoint: { ...current, nodeId: scene.startNodeId }, updatedAt: now() };
          }, false)} className="glass hidden min-h-11 items-center rounded-full px-3 text-xs font-semibold sm:flex">Recommencer la scène</button>}
          {onPreviewSettings && (
            <button type="button" onClick={onPreviewSettings} aria-label="Réglages de l'aperçu" title="Réglages de l'aperçu" aria-haspopup="dialog" className="glass grid size-11 shrink-0 place-items-center rounded-full">
              <Icon name="sliders" />
            </button>
          )}
          {isPreview && <span className="hidden sm:block"><Badge tone="soon">Extrait démo</Badge></span>}
          <SceneSoundtrack scene={scene} nodeId={state.nodeId} />
          <button type="button" onClick={() => setJournalOpen(true)} aria-label="Ouvrir le journal" aria-haspopup="dialog" className="glass grid size-11 shrink-0 place-items-center rounded-full">
            <Icon name="journal" />
          </button>
        </div>
        {issue && (
          <p role="alert" className="mx-4 mb-2 max-w-md rounded-2xl bg-ink-950/90 px-4 py-2 text-center text-xs text-gold-300 sm:mx-auto">
            {saveNotice}
            {(issue === "diverged" || issue === "conflict") && (
              <button type="button" onClick={onReload} className="ml-2 font-bold text-cream-50 underline underline-offset-2">
                {issue === "diverged" ? "Choisir" : "Reprendre"}
              </button>
            )}
          </p>
        )}
        <div className="flex justify-center px-4" aria-live="polite">
          <AnimatePresence mode="wait">
            {feedback && (
              <motion.ul key={feedback.key} initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex max-w-xl flex-wrap justify-center gap-2">
                {feedback.items.map((item, i) => (
                  <li key={i} className="glass flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs sm:text-sm">
                    <Icon name={item.icon} className="size-4 text-ember-300" /> {item.text}
                  </li>
                ))}
              </motion.ul>
            )}
          </AnimatePresence>
        </div>
      </header>

      <div className="pb-safe absolute inset-x-0 bottom-0 z-20">
        <div className="mx-auto w-full max-w-2xl p-4 md:pb-10">
          {line && !choosingLook && (
            <DialogueBox
              key={`${state.sceneId}/${node!.id}`}
              line={line}
              busy={busy}
              onAdvance={() =>
                live.current && !previewStore
                  ? runPlaythrough((id) => getPlaythroughRepository(playerId).advance(playerId, id))
                  : commit((p) => advanceProgress(narrative, p, now()))
              }
            />
          )}
          {state.status === "playing" && node?.type === "choice" && !choosingLook && (
            <ChoiceList
              key={`${state.sceneId}/${node.id}`}
              prompt={interpolateText(node.prompt, playerName)}
              choices={listChoices(node, state, narrative).map((entry) => ({ ...entry, choice: { ...entry.choice, label: interpolateText(entry.choice.label, playerName) } }))}
              busy={busy}
              onChoose={(id) =>
                live.current && !previewStore
                  ? runPlaythrough((ptId) => getPlaythroughRepository(playerId).applyChoice(playerId, ptId, id))
                  : commit((p) => chooseInProgress(narrative, p, id, now()))
              }
            />
          )}
          {outcome && (
            <div key={`${state.chapterId}/${state.endingId}`} className="animate-rise-in rounded-3xl border border-white/10 bg-ink-950/90 p-7 text-center backdrop-blur-xl">
              <p className="text-xs font-bold tracking-[0.2em] text-ember-300 uppercase">
                {outcome.ending ? endingKindLabels[outcome.ending.kind] : "Fin du chapitre"}
              </p>
              <h2 className="mt-3 font-display text-3xl">{interpolateText(outcome.title, playerName)}</h2>
              <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-cream-300">{interpolateText(outcome.text, playerName)}</p>
              {outcome.ending && (
                <p className="mt-3 text-xs text-cream-400">
                  Fins découvertes : {progress.endingsReached.length} / {narrative.endings.length}
                </p>
              )}
              <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row sm:flex-wrap">
                {nextChapterId && (
                  <Button
                    disabled={busy}
                    onClick={() =>
                      live.current && !previewStore
                        ? runPlaythrough((id) => getPlaythroughRepository(playerId).continueChapter(playerId, id), false)
                        : commit((p) => continueToNextChapter(narrative, p, now()), false)
                    }
                  >
                    {nextChapter ? `Chapitre ${nextChapter.number}` : "Chapitre suivant"} <Icon name="arrowRight" className="size-4" />
                  </Button>
                )}
                {!hasPlaythrough && (
                  <Button variant={nextChapterId ? "secondary" : "primary"} disabled={busy} onClick={() => commit((p) => replayChapter(narrative, p, state.chapterId, now()), false)}>
                    <Icon name="refresh" className="size-4" /> {isFirstChapter ? "Rejouer" : "Rejouer le chapitre"}
                  </Button>
                )}
                {hasPlaythrough && isFirstChapter && (
                  <Button variant={nextChapterId ? "secondary" : "primary"} disabled={busy} onClick={restart}>
                    <Icon name="refresh" className="size-4" /> Rejouer
                  </Button>
                )}
                {!isFirstChapter && !nextChapterId && (
                  <Button variant="secondary" disabled={busy} onClick={restart}>Recommencer l&apos;histoire</Button>
                )}
                <ButtonLink href={exitHref} variant="secondary">{previewStore ? "Retour à l'éditeur" : "Retour à l'histoire"}</ButtonLink>
              </div>
            </div>
          )}
        </div>
      </div>

      {journalOpen && <Journal narrative={narrative} progress={progress} state={state} cast={namedCast} saveNotice={saveNotice} onRestart={restart} onClose={() => setJournalOpen(false)} />}
    </main>
  );
}
