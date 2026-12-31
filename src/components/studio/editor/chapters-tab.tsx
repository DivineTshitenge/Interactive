"use client";

import { Reorder, useDragControls } from "motion/react";
import type { ReactNode } from "react";
import { EmptyState } from "@/components/ui/empty-state";
import { pluralize } from "@/lib/format";
import type { StudioChapter } from "@/studio/model";
import { createScript, findUsages, move } from "@/studio/script";
import { Btn, Check, IconBtn, MoveButtons, NumberInput, TextArea, TextInput, useFeedback } from "../ui";
import { newChapter } from "./chapter-helpers";
import { useEditor } from "./editor-context";

function ChapterItem({ id, number, children }: { id: string; number: number; children: ReactNode }) {
  const controls = useDragControls();
  return (
    <Reorder.Item value={id} dragListener={false} dragControls={controls} className="relative flex gap-3 rounded-2xl border border-white/[0.07] bg-ink-900 p-4">
      <span onPointerDown={(e) => controls.start(e)} title="Glisser pour réordonner" className="bg-ember grid size-10 shrink-0 cursor-grab touch-none place-items-center rounded-full font-display text-lg text-ink-950 select-none">{number}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </Reorder.Item>
  );
}

export function ChaptersTab() {
  const { doc, update, updateChapter, go, preview } = useEditor();
  const { confirm } = useFeedback();
  const setList = (f: (l: StudioChapter[]) => StudioChapter[]) => update((d) => ({ ...d, chapters: f(d.chapters) }));
  const add = () => update((d) => ({ ...d, chapters: [...d.chapters, newChapter(d)] }));

  const remove = async (c: StudioChapter) => {
    const others = doc.chapters.flatMap((o) => (o.id !== c.id && o.script ? [o.script] : []));
    const used = Object.keys(c.script?.scenes ?? {}).flatMap((id) => findUsages(others, { kind: "scene", id }));
    const ok = await confirm({
      title: "Supprimer ce chapitre ?",
      confirmLabel: "Supprimer",
      message: `« ${c.title} » et tout son scénario seront supprimés.${used.length ? ` Attention : d'autres chapitres y font référence (${[...new Set(used.map((s) => s.title))].join(", ")}).` : ""}${doc.publishedAt ? " Les joueurs arrêtés dans ce chapitre reprendront l'histoire au début." : ""}`,
    });
    if (ok) setList((l) => l.filter((x) => x.id !== c.id));
  };

  if (!doc.chapters.length) {
    return <EmptyState icon="journal" title="Aucun chapitre" description="Créez le premier chapitre pour commencer à écrire." action={<Btn variant="primary" icon="plus" onClick={add}>Ajouter un chapitre</Btn>} />;
  }

  return (
    <div className="max-w-4xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-cream-400">Les joueurs débloquent les chapitres dans cet ordre. Glissez un numéro ou utilisez les flèches.</p>
        <Btn variant="primary" icon="plus" onClick={add}>Ajouter un chapitre</Btn>
      </div>
      <Reorder.Group as="ol" axis="y" values={doc.chapters.map((c) => c.id)} onReorder={(ids: string[]) => setList((l) => ids.flatMap((id) => l.find((c) => c.id === id) ?? []))} className="flex flex-col gap-3">
        {doc.chapters.map((c, i) => {
          const scenes = Object.keys(c.script?.scenes ?? {}).length;
          return (
            <ChapterItem key={c.id} id={c.id} number={i + 1}>
              <div className="flex flex-wrap items-end gap-3">
                <TextInput className="min-w-48 flex-1" label="Titre du chapitre" value={c.title} maxLength={120} onValue={(title) => updateChapter(c.id, (x) => ({ ...x, title }))} />
                <NumberInput className="w-28" label="Durée (min)" min={1} max={1000} fallback={10} value={c.durationMinutes} onValue={(v) => updateChapter(c.id, (x) => ({ ...x, durationMinutes: v ?? 10 }))} />
                <div className="flex">
                  <MoveButtons index={i} count={doc.chapters.length} label={`le chapitre ${i + 1}`} onMove={(a, b) => setList((l) => move(l, a, b))} />
                  <IconBtn icon="trash" danger label={`Supprimer le chapitre ${i + 1}`} onClick={() => void remove(c)} />
                </div>
              </div>
              <TextArea className="mt-3" label="Résumé" rows={2} value={c.summary} maxLength={600} onValue={(summary) => updateChapter(c.id, (x) => ({ ...x, summary }))} />
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <div className="flex-1">
                  {c.script ? (
                    <Check label="Jouable" hint={c.isAvailable ? pluralize(scenes, "scène") : "Affiché « À venir » aux joueurs."} checked={c.isAvailable} onChange={(isAvailable) => updateChapter(c.id, (x) => ({ ...x, isAvailable }))} />
                  ) : (
                    <p className="text-sm text-cream-400">Aucun scénario pour ce chapitre.</p>
                  )}
                </div>
                {c.script ? (
                  <>
                    <Btn icon="eye" onClick={() => preview(c.id)}>Tester</Btn>
                    <Btn icon="pen" onClick={() => go({ tab: "scenario", chapterId: c.id })}>Écrire le scénario</Btn>
                  </>
                ) : (
                  <Btn icon="pen" onClick={() => {
                    updateChapter(c.id, (x) => ({ ...x, script: createScript(doc.id, c.id) }));
                    go({ tab: "scenario", chapterId: c.id });
                  }}>Créer le scénario</Btn>
                )}
              </div>
            </ChapterItem>
          );
        })}
      </Reorder.Group>
    </div>
  );
}
