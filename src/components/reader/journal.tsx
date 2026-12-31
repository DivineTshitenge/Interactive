"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { EndingsList } from "@/components/progress/endings-list";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { ProgressBar } from "@/components/ui/progress-bar";
import type { Id } from "@/domain/common";
import { findScene, getChapter } from "@/engine/narrative/scenes";
import type { ChoiceRecord, GameState, StoryNarrative } from "@/engine/narrative/types";
import { visibleJournalVariables } from "@/data/playthroughs/reader";
import type { StoryProgress } from "@/engine/progression";
import { getAffinity } from "@/engine/relationships";
import { getStat, statRatio, type StatDefinition } from "@/engine/stats";

interface JournalProps {
  narrative: StoryNarrative;
  progress: StoryProgress;
  state: GameState;
  cast: { id: Id; name: string }[];
  saveNotice: string;
  onRestart: () => void;
  onClose: () => void;
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-7">
      <h3 className="mb-3 text-xs font-bold tracking-[0.18em] text-ember-300 uppercase">{title}</h3>
      {children}
    </section>
  );
}

function Gauge({ definition, value }: { definition: StatDefinition; value: number }) {
  return (
    <div>
      <div className="mb-1.5 flex justify-between text-sm">
        <span className="text-cream-300">{definition.label}</span>
        <span className="font-semibold tabular-nums">{value}</span>
      </div>
      <ProgressBar value={statRatio(definition, value)} label={`${definition.label} : ${value}`} />
    </div>
  );
}

function choiceLabel(narrative: StoryNarrative, record: ChoiceRecord): string | null {
  try {
    const node = getChapter(narrative, record.chapterId).scenes[record.sceneId]?.nodes[record.nodeId];
    return node?.type === "choice" ? (node.choices.find((c) => c.id === record.choiceId)?.label ?? null) : null;
  } catch {
    return null;
  }
}

export function Journal({ narrative, progress, state, cast, saveNotice, onRestart, onClose }: JournalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const stats = narrative.stats.filter((s) => !s.hidden);
  const relationStats = narrative.relationshipStats.filter((s) => !s.hidden);
  const variables = visibleJournalVariables(narrative, state);
  const relations = cast.filter((c) => state.relationships[c.id]);
  const unlocked = state.unlockedScenes.flatMap((id) => findScene(narrative, id) ?? []);
  const choices = state.history.flatMap((h) => choiceLabel(narrative, h) ?? []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="journal-title"
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
      className="animate-rise-in m-0 mt-auto ml-auto max-h-[85dvh] w-full max-w-none overflow-y-auto rounded-t-3xl border border-white/10 bg-ink-900 text-cream-50 backdrop:bg-black/60 md:mt-0 md:h-dvh md:max-h-dvh md:max-w-md md:rounded-none md:rounded-l-3xl"
    >
      <div className="p-6 pb-10">
        <div className="flex items-center justify-between">
          <h2 id="journal-title" className="font-display text-2xl">Journal</h2>
          <button type="button" onClick={() => ref.current?.close()} aria-label="Fermer le journal" className="glass grid size-10 place-items-center rounded-full">
            <Icon name="close" className="size-4" />
          </button>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-cream-400">{saveNotice}</p>

        {stats.length > 0 && (
          <Block title="Vos statistiques">
            <div className="flex flex-col gap-3">
              {stats.map((s) => <Gauge key={s.id} definition={s} value={getStat(state.stats, s)} />)}
            </div>
          </Block>
        )}

        {variables.length > 0 && (
          <Block title="Notes">
            <ul className="flex flex-col gap-2 text-sm">
              {variables.map((variable) => (
                <li key={variable.id} className="flex justify-between gap-3 rounded-2xl bg-ink-800 px-4 py-3">
                  <span className="text-cream-300">{variable.label}</span>
                  <span className="font-semibold tabular-nums">{String(variable.value)}</span>
                </li>
              ))}
            </ul>
          </Block>
        )}

        {relationStats.length > 0 && (
          <Block title="Relations">
            {relations.length === 0 && <p className="text-sm text-cream-400">Vos liens évolueront au fil de vos choix.</p>}
            <div className="flex flex-col gap-3">
              {relations.map((c) => (
                <div key={c.id} className="rounded-2xl bg-ink-800 p-4">
                  <p className="mb-3 font-display text-lg">{c.name}</p>
                  <div className="flex flex-col gap-3">
                    {relationStats.map((s) => <Gauge key={s.id} definition={s} value={getAffinity(state.relationships, c.id, s.id, narrative.relationshipStats)} />)}
                  </div>
                </div>
              ))}
            </div>
          </Block>
        )}

        <Block title="Scènes débloquées">
          {unlocked.length === 0 ? (
            <p className="text-sm text-cream-400">Aucune scène cachée débloquée pour l&apos;instant.</p>
          ) : (
            <ul className="flex flex-col gap-2 text-sm">
              {unlocked.map((s) => (
                <li key={s.id} className="flex items-center gap-2"><Icon name="unlock" className="size-4 text-malachite-300" />{s.title}</li>
              ))}
            </ul>
          )}
        </Block>

        <Block title="Vos choix">
          {choices.length === 0 ? (
            <p className="text-sm text-cream-400">Vous n&apos;avez encore fait aucun choix.</p>
          ) : (
            <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm text-cream-300">
              {choices.map((label, i) => <li key={i}>{label}</li>)}
            </ol>
          )}
        </Block>

        {narrative.endings.length > 0 && (
          <Block title={`Fins obtenues · ${progress.endingsReached.length}/${narrative.endings.length}`}>
            <EndingsList endings={narrative.endings} reached={progress.endingsReached} />
          </Block>
        )}

        <div className="mt-8 flex flex-col gap-2">
          {confirming ? (
            <>
              <p className="text-sm text-cream-300">Une nouvelle partie va commencer. L&apos;ancienne sera mise de côté, sans être effacée. Les fins déjà obtenues restent acquises.</p>
              <Button onClick={onRestart}>Confirmer</Button>
              <Button variant="ghost" onClick={() => setConfirming(false)}>Annuler</Button>
            </>
          ) : (
            <Button variant="secondary" onClick={() => setConfirming(true)}>
              <Icon name="refresh" className="size-4" /> Recommencer l&apos;histoire
            </Button>
          )}
        </div>
      </div>
    </dialog>
  );
}
