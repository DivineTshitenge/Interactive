"use client";

import { useState, type FormEvent } from "react";
import { invalidateCatalog } from "@/components/stories/use-catalog";
import type { StudioCategory } from "@/data/supabase/studio-repository";
import { pluralize } from "@/lib/format";
import { move } from "@/studio/script";
import { useListing, useStudio } from "./context";
import { Btn, Header, IconBtn, inputClass, Loaded, MoveButtons, Panel, useFeedback, useTask } from "./ui";

function CategoryRow({ category, count, index, total, busy, onRename, onMove, onDelete }: {
  category: StudioCategory; count: number; index: number; total: number; busy: boolean;
  onRename: (label: string) => void; onMove: (from: number, to: number) => void; onDelete: () => void;
}) {
  const [label, setLabel] = useState(category.label);
  const changed = label.trim() !== category.label && label.trim() !== "";
  return (
    <li className="flex flex-wrap items-center gap-2 py-2">
      <MoveButtons index={index} count={total} label={category.label} onMove={onMove} />
      <form className="flex min-w-48 flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); if (changed) onRename(label.trim()); }}>
        <input aria-label={`Nom de la catégorie ${category.label}`} className={inputClass} value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} />
        {changed && <Btn type="submit" variant="primary" disabled={busy}>Enregistrer</Btn>}
      </form>
      <span className="w-24 text-right text-sm text-cream-400">{pluralize(count, "histoire")}</span>
      <IconBtn icon="trash" danger label={`Supprimer ${category.label}`} disabled={busy} onClick={onDelete} />
    </li>
  );
}

export function CategoriesManager() {
  const { studio, categories } = useStudio();
  const listing = useListing();
  const { confirm } = useFeedback();
  const { busy, run } = useTask();
  const [label, setLabel] = useState("");

  const apply = (task: () => Promise<unknown>, success?: string) =>
    run(async () => {
      await task();
      invalidateCatalog();
      await categories.reload();
    }, success);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const next = Math.max(0, ...(categories.data ?? []).map((c) => c.position)) + 1;
    if (label.trim() && (await apply(() => studio.createCategory(label, next), "Catégorie créée."))) setLabel("");
  };

  return (
    <>
      <Header title="Catégories" description="Les genres proposés dans le catalogue. Les changements sont visibles immédiatement." />
      <Panel className="max-w-3xl">
        <form onSubmit={add} className="mb-4 flex gap-2">
          <input aria-label="Nouvelle catégorie" placeholder="Nouvelle catégorie" className={inputClass} value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} />
          <Btn type="submit" variant="primary" icon="plus" disabled={!label.trim() || busy}>Ajouter</Btn>
        </form>
        <Loaded resource={categories}>
          {(list) => (
            <ul className="divide-y divide-white/5">
              {list.map((c, i) => {
                const count = listing.data?.stories.filter((s) => s.categoryIds.includes(c.id)).length ?? 0;
                return (
                  <CategoryRow
                    key={`${c.id}:${c.label}`}
                    category={c} count={count} index={i} total={list.length} busy={busy}
                    onRename={(value) => void apply(() => studio.updateCategory(c.id, { label: value }), "Catégorie renommée.")}
                    onMove={(from, to) => void apply(() => Promise.all(move(list, from, to).map((x, n) => (x.position === n + 1 ? null : studio.updateCategory(x.id, { position: n + 1 })))))}
                    onDelete={async () => {
                      const ok = await confirm(count
                        ? { title: "Catégorie utilisée", message: `« ${c.label} » est utilisée par ${pluralize(count, "histoire")}. Retirez-la de ces histoires avant de la supprimer.`, blocked: true }
                        : { title: "Supprimer la catégorie ?", message: `« ${c.label} » sera retirée du catalogue.`, confirmLabel: "Supprimer" });
                      if (ok) await apply(() => studio.deleteCategory(c.id), "Catégorie supprimée.");
                    }}
                  />
                );
              })}
            </ul>
          )}
        </Loaded>
      </Panel>
    </>
  );
}
