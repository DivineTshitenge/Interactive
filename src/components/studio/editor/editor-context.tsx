"use client";

import { createContext, useContext } from "react";
import type { Id } from "@/domain/common";
import type { ChapterScript } from "@/engine/narrative/types";
import type { NarrativeRules, StudioChapter, StudioStory } from "@/studio/model";
import { findUsages, type Reference } from "@/studio/script";
import { useFeedback } from "../ui";

export type EditorTab = "infos" | "personnages" | "apparence" | "chapitres" | "scenario" | "dialogues" | "sons" | "transitions" | "apercu" | "regles" | "publication";

export interface EditorLocation {
  tab: EditorTab;
  chapterId?: Id;
  sceneId?: Id;
  nodeId?: Id;
  characterId?: Id;
}

export interface EditorContextValue {
  doc: StudioStory;
  update: (change: (doc: StudioStory) => StudioStory) => void;
  location: EditorLocation;
  go: (location: EditorLocation) => void;
  preview: (chapterId?: Id, sceneId?: Id, nodeId?: Id) => void;
}

export const EditorContext = createContext<EditorContextValue | null>(null);

export function useEditor() {
  const ctx = useContext(EditorContext);
  if (!ctx) throw new Error("EditorContext manquant");
  const { doc, update } = ctx;
  return {
    ...ctx,
    patch: (p: Partial<StudioStory>) => update((d) => ({ ...d, ...p })),
    patchRules: (change: (r: NarrativeRules) => Partial<NarrativeRules>) => update((d) => ({ ...d, rules: { ...d.rules, ...change(d.rules) } })),
    updateChapter: (id: Id, change: (c: StudioChapter) => StudioChapter) => update((d) => ({ ...d, chapters: d.chapters.map((c) => (c.id === id ? change(c) : c)) })),
    updateScript: (id: Id, change: (s: ChapterScript) => ChapterScript) =>
      update((d) => ({ ...d, chapters: d.chapters.map((c) => (c.id === id && c.script ? { ...c, script: change(c.script) } : c)) })),
    scripts: doc.chapters.flatMap((c) => c.script ?? []),
  };
}

/** Confirmation de suppression, refusée tant que le scénario utilise l'élément. */
export function useGuardedDelete() {
  const { scripts } = useEditor();
  const { confirm } = useFeedback();
  return async (ref: Reference, name: string, message = `« ${name} » sera supprimé.`) => {
    const used = findUsages(scripts, ref);
    if (used.length) {
      await confirm({ title: "Suppression impossible", blocked: true, message: `« ${name} » est utilisé dans le scénario : ${used.map((s) => s.title).join(", ")}. Retirez d'abord ces références.` });
      return false;
    }
    return confirm({ title: "Confirmer la suppression", message, confirmLabel: "Supprimer" });
  };
}

/** Applique des champs facultatifs et retire ceux qui sont vides. */
export function withOptional<T extends object>(value: T, patch: Partial<T>): T {
  const next = { ...value, ...patch } as Record<string, unknown>;
  for (const [k, v] of Object.entries(patch)) if (v === undefined || v === "" || v === false || (Array.isArray(v) && v.length === 0)) delete next[k];
  return next as T;
}
