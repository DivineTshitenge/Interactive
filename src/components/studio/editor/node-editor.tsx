"use client";

import { useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import type { BranchNode, Choice, ChoiceNode, DialogueKind, DialogueNode, DialogueVariant, EndNode, Stage, StoryNode } from "@/engine/narrative/types";
import { cn } from "@/lib/cn";
import { randomId } from "@/studio/model";
import { createChoice, exitOf, move, type NodeType } from "@/studio/script";
import { Btn, Check, IconBtn, inputClass, MoveButtons, optionsOf, Select, SelectInput, TextArea, TextInput, useFeedback } from "../ui";
import { withOptional } from "./editor-context";
import { ConditionsEditor, EffectsEditor, nodeTypeLabels, TargetSelect, useScope } from "./logic";
import { StageEditor } from "./stage-editor";

export const nodeIcons: Record<NodeType, IconName> = { dialogue: "chat", choice: "branch", branch: "filter", end: "flag" };
const tones: Record<NodeType, string> = { dialogue: "text-cream-300", choice: "text-ember-300", branch: "text-lagoon-300", end: "text-malachite-300" };
const kindLabels: Record<DialogueKind, string> = { narration: "Narration", speech: "Parole", thought: "Pensée" };

function Fold({ label, count, children, defaultOpen = false }: { label: string; count?: number; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-9 items-center gap-1.5 text-xs font-semibold text-cream-400 hover:text-cream-50">
        <Icon name="chevronRight" className={cn("size-3.5 transition", open && "rotate-90")} />
        {label}
        {!!count && <span className="rounded-full bg-ember-400/20 px-1.5 text-ember-300">{count}</span>}
      </button>
      {open && <div className="flex flex-col gap-4 pt-2 pb-1">{children}</div>}
    </div>
  );
}

function Next({ children, label = "Ensuite" }: { children: ReactNode; label?: string }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-cream-400"><Icon name="arrowRight" className="size-3.5" />{label}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function DialogueFields({ node, set }: { node: DialogueNode; set: (n: StoryNode) => void }) {
  const { doc } = useScope();
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <div className="w-36">
          <Select aria-label="Type de réplique" value={node.kind} options={optionsOf(kindLabels)}
            onValue={(k) => set({ ...node, kind: k as DialogueKind, speakerId: k === "narration" ? null : (node.speakerId ?? doc.characters[0]?.id ?? null) })} />
        </div>
        {node.kind !== "narration" && (
          <div className="min-w-40 flex-1">
            <Select aria-label="Personnage qui parle" value={node.speakerId ?? ""} options={doc.characters.map((c) => ({ value: c.id, label: c.name }))} onValue={(speakerId) => set({ ...node, speakerId })} />
          </div>
        )}
      </div>
      <textarea aria-label="Texte de repli" rows={2} maxLength={2000} placeholder={node.kind === "narration" ? "Décrivez la scène…" : "Que dit le personnage ?"} className={cn(inputClass, "field-sizing-content min-h-16 py-2 leading-relaxed")} value={node.text} onChange={(e) => set({ ...node, text: e.target.value })} />
      <Next><TargetSelect label="Suite du dialogue" selfId={node.id} value={node.next} onChange={(next) => next && set({ ...node, next })} /></Next>
      <DialogueVariants node={node} set={set} />
    </>
  );
}

function DialogueVariants({ node, set }: { node: DialogueNode; set: (n: StoryNode) => void }) {
  const { doc } = useScope();
  const variants = node.variants ?? [];
  const setVariant = (i: number, variant: DialogueVariant) => set(withOptional(node, { variants: variants.map((v, n) => (n === i ? variant : v)) }));
  return (
    <Fold label="Variantes de dialogue" count={variants.length}>
      <p className="text-xs text-cream-400">La première variante dont les conditions passent est jouée. Sinon, le texte de repli ci-dessus.</p>
      {variants.map((variant, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-xl border border-plum-400/30 bg-ink-800/50 p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-plum-400">Variante {i + 1}</span>
            <IconBtn icon="trash" danger label={`Supprimer la variante ${i + 1}`} onClick={() => set(withOptional(node, { variants: variants.filter((_, n) => n !== i) }))} />
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="w-36">
              <Select aria-label="Type de la variante" value={variant.kind ?? ""} options={[{ value: "", label: "Comme le repli" }, ...optionsOf(kindLabels)]}
                onValue={(k) => setVariant(i, withOptional(variant, { kind: (k || undefined) as DialogueKind | undefined }))} />
            </div>
            {(variant.kind ?? node.kind) !== "narration" && (
              <div className="min-w-40 flex-1">
                <Select aria-label="Personnage de la variante" value={variant.speakerId === undefined ? "" : (variant.speakerId ?? "")}
                  options={[{ value: "", label: "Comme le repli" }, ...doc.characters.map((c) => ({ value: c.id, label: c.name }))]}
                  onValue={(speakerId) => setVariant(i, withOptional(variant, { speakerId: speakerId ? speakerId : undefined }))} />
              </div>
            )}
          </div>
          <textarea aria-label={`Texte de la variante ${i + 1}`} rows={2} maxLength={2000} className={cn(inputClass, "field-sizing-content min-h-16 py-2 leading-relaxed")} value={variant.text} onChange={(e) => setVariant(i, { ...variant, text: e.target.value })} />
          <ConditionsEditor title="Si" conditions={variant.conditions} onChange={(conditions) => setVariant(i, { ...variant, conditions })} />
        </div>
      ))}
      <Btn icon="plus" className="self-start" onClick={() => set({ ...node, variants: [...variants, { conditions: [], text: node.text }] })}>Ajouter une variante</Btn>
    </Fold>
  );
}

function ChoiceFields({ node, set }: { node: ChoiceNode; set: (n: StoryNode) => void }) {
  const { confirm } = useFeedback();
  const setChoice = (id: string, c: Choice) => set({ ...node, choices: node.choices.map((x) => (x.id === id ? c : x)) });
  return (
    <>
      <input aria-label="Question posée au joueur" placeholder="Question posée au joueur" maxLength={300} className={inputClass} value={node.prompt} onChange={(e) => set({ ...node, prompt: e.target.value })} />
      <ol className="flex flex-col gap-3">
        {node.choices.map((c, i) => {
          const rules = (c.conditions?.length ?? 0) + (c.effects?.length ?? 0);
          return (
            <li key={c.id} className="flex flex-col gap-2 rounded-xl border border-ember-400/20 bg-ink-800/50 p-3">
              <div className="flex items-center gap-1">
                <span className="w-5 shrink-0 text-center text-xs font-bold text-ember-300">{i + 1}</span>
                <input aria-label={`Option ${i + 1}`} placeholder="Texte de l'option" maxLength={200} className={inputClass} value={c.label} onChange={(e) => setChoice(c.id, { ...c, label: e.target.value })} />
                <MoveButtons index={i} count={node.choices.length} label={`l'option ${i + 1}`} onMove={(a, b) => set({ ...node, choices: move(node.choices, a, b) })} />
                <IconBtn icon="trash" danger label={`Supprimer l'option ${i + 1}`} disabled={node.choices.length === 1} onClick={async () => {
                  if ((!c.label && !rules) || (await confirm({ title: "Supprimer cette option ?", message: `« ${c.label || `Option ${i + 1}`} » et ses règles seront supprimées.`, confirmLabel: "Supprimer" }))) set({ ...node, choices: node.choices.filter((x) => x.id !== c.id) });
                }} />
              </div>
              <Next><TargetSelect label={`Suite de l'option ${i + 1}`} selfId={node.id} value={c.next} onChange={(next) => next && setChoice(c.id, { ...c, next })} /></Next>
              <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" checked={!!c.important} onChange={(e) => setChoice(c.id, withOptional(c, { important: e.target.checked }))} className="size-4 accent-sun-400" />
                <span className="flex items-center gap-1.5">
                  <Icon name="diamond" className={cn("size-3.5", c.important ? "text-sun-400" : "text-cream-400")} />
                  Choix important
                </span>
              </label>
              <Fold label="Conséquences et conditions" count={rules}>
                <EffectsEditor effects={c.effects} onChange={(effects) => setChoice(c.id, withOptional(c, { effects }))} />
                <ConditionsEditor conditions={c.conditions} onChange={(conditions) => setChoice(c.id, withOptional(c, { conditions }))} />
                <div className="grid gap-3 md:grid-cols-2">
                  <TextInput label="Indice si verrouillé" value={c.lockedHint ?? ""} maxLength={120} onValue={(lockedHint) => setChoice(c.id, withOptional(c, { lockedHint }))} />
                  <TextInput label="Voie" placeholder="ex. alliance" hint="Une voie peut être fermée par une conséquence." value={c.pathId ?? ""} maxLength={60} onValue={(pathId) => setChoice(c.id, withOptional(c, { pathId }))} />
                </div>
                <Check label="Masquer l'option tant qu'elle est indisponible" checked={!!c.hiddenWhenLocked} onChange={(hiddenWhenLocked) => setChoice(c.id, withOptional(c, { hiddenWhenLocked }))} />
              </Fold>
            </li>
          );
        })}
      </ol>
      <Btn icon="plus" className="self-start" onClick={() => set({ ...node, choices: [...node.choices, createChoice(exitOf(node) ?? node.id)] })}>Ajouter une option</Btn>
      <Next label="Si aucune option"><TargetSelect label="Repli si aucune option n'est disponible" selfId={node.id} empty="Aucun repli" value={node.fallback} onChange={(fallback) => set(withOptional(node, { fallback }))} /></Next>
    </>
  );
}

function BranchFields({ node, set }: { node: BranchNode; set: (n: StoryNode) => void }) {
  const { confirm } = useFeedback();
  const setBranch = (i: number, b: BranchNode["branches"][number]) => set({ ...node, branches: node.branches.map((x, n) => (n === i ? b : x)) });
  return (
    <>
      <p className="text-xs text-cream-400">Le moteur suit la première branche dont les conditions sont remplies.</p>
      {node.branches.map((b, i) => (
        <div key={b.id ?? i} className="flex flex-col gap-2 rounded-xl border border-lagoon-400/20 bg-ink-800/50 p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-lagoon-300">Branche {i + 1}</span>
            <span className="flex">
              <MoveButtons index={i} count={node.branches.length} label={`la branche ${i + 1}`} onMove={(x, y) => set({ ...node, branches: move(node.branches, x, y) })} />
              <IconBtn icon="trash" danger label={`Supprimer la branche ${i + 1}`} onClick={async () => {
                if (!b.conditions.length || (await confirm({ title: "Supprimer cette branche ?", message: `La branche ${i + 1} et ses conditions seront supprimées.`, confirmLabel: "Supprimer" }))) set({ ...node, branches: node.branches.filter((_, n) => n !== i) });
              }} />
            </span>
          </div>
          <ConditionsEditor title={b.conditions.length ? "Si" : "Si (toujours vraie sans condition)"} conditions={b.conditions} onChange={(conditions) => setBranch(i, { ...b, conditions })} />
          <Next><TargetSelect label={`Suite de la branche ${i + 1}`} selfId={node.id} value={b.next} onChange={(next) => next && setBranch(i, { ...b, next })} /></Next>
          <Fold label="Conséquences" count={b.effects?.length}><EffectsEditor effects={b.effects} onChange={(effects) => setBranch(i, withOptional(b, { effects }))} /></Fold>
        </div>
      ))}
      <Btn icon="plus" className="self-start" onClick={() => set({ ...node, branches: [...node.branches, { id: `b-${randomId(6)}`, conditions: [], next: node.fallback }] })}>Ajouter une branche</Btn>
      <Next label="Sinon"><TargetSelect label="Suite par défaut" selfId={node.id} value={node.fallback} onChange={(fallback) => fallback && set({ ...node, fallback })} /></Next>
    </>
  );
}

function EndFields({ node, set }: { node: EndNode; set: (n: StoryNode) => void }) {
  const { doc } = useScope();
  const ending = doc.rules.endings.find((e) => e.id === node.endingId);
  return (
    <>
      <div className="grid gap-3 md:grid-cols-2">
        <SelectInput label="Issue" value={node.endingId ?? ""} options={[{ value: "", label: "Fin du chapitre" }, ...doc.rules.endings.map((e) => ({ value: e.id, label: `Fin de l'histoire : ${e.title}` }))]} onValue={(endingId) => set(withOptional(node, { endingId }))} />
        <TextInput label="Titre (facultatif)" placeholder={ending?.title ?? "Fin du chapitre"} value={node.title ?? ""} maxLength={120} onValue={(title) => set(withOptional(node, { title }))} />
      </div>
      <TextArea label="Texte (facultatif)" rows={2} placeholder={ending?.text} value={node.text ?? ""} maxLength={1000} onValue={(text) => set(withOptional(node, { text }))} />
    </>
  );
}

interface Props {
  node: StoryNode;
  index: number;
  count: number;
  unreachable: boolean;
  highlighted: boolean;
  inheritedStage: Stage;
  onChange: (n: StoryNode) => void;
  onMove: (from: number, to: number) => void;
  onRemove: () => void;
  onStart: () => void;
  onInsert: (type: NodeType) => void;
}

export function NodeEditor({ node, index, count, unreachable, highlighted, inheritedStage, onChange, onMove, onRemove, onStart, onInsert }: Props) {
  const { scene } = useScope();
  const isStart = scene.startNodeId === node.id;
  const simple = node.type === "dialogue" || node.type === "end" ? node : null;
  const extras = (simple?.effects?.length ?? 0) + (node.stage ? 1 : 0);
  return (
    <li id={`node-${node.id}`} className={cn("scroll-mt-24 rounded-2xl border bg-ink-900 p-3 md:p-4", highlighted ? "border-ember-400" : isStart ? "border-malachite-400/40" : "border-white/[0.07]")}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className={cn("flex items-center gap-1.5 text-xs font-bold tracking-wide uppercase", tones[node.type])}><Icon name={nodeIcons[node.type]} className="size-4" />#{index + 1} {nodeTypeLabels[node.type]}</span>
        {isStart ? <span className="rounded-full bg-malachite-400/15 px-2 py-0.5 text-xs text-malachite-300">Début</span> : (
          <button type="button" onClick={onStart} className="rounded-full px-2 py-0.5 text-xs text-cream-400 hover:bg-white/10 hover:text-cream-50">Définir comme début</button>
        )}
        {unreachable && <span className="rounded-full bg-gold-400/15 px-2 py-0.5 text-xs text-gold-300">Inaccessible</span>}
        <span className="ml-auto flex items-center">
          {node.type !== "end" && (
            <select aria-label={`Insérer après le bloc ${index + 1}`} title="Insérer après" value="" onChange={(e) => onInsert(e.target.value as NodeType)} className="h-9 w-24 cursor-pointer rounded-lg bg-transparent px-1 text-xs text-cream-400 hover:bg-white/10 [&>option]:bg-ink-900">
              <option value="">+ Insérer</option>
              {optionsOf(nodeTypeLabels).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          )}
          <MoveButtons index={index} count={count} label={`le bloc ${index + 1}`} onMove={onMove} />
          <IconBtn icon="trash" danger label={`Supprimer le bloc ${index + 1}`} disabled={count === 1} onClick={onRemove} />
        </span>
      </div>
      <div className="flex flex-col gap-3">
        {node.type === "dialogue" && <DialogueFields node={node} set={onChange} />}
        {node.type === "choice" && <ChoiceFields node={node} set={onChange} />}
        {node.type === "branch" && <BranchFields node={node} set={onChange} />}
        {node.type === "end" && <EndFields node={node} set={onChange} />}
        <Fold label={simple ? "Conséquences et mise en scène" : "Mise en scène"} count={extras}>
          {simple && <EffectsEditor effects={simple.effects} onChange={(effects) => onChange(withOptional<DialogueNode | EndNode>(simple, { effects }))} />}
          <div>
            <Check label="Changer la mise en scène à ce bloc" checked={!!node.stage} onChange={(on) => onChange(withOptional<StoryNode>(node, { stage: on ? structuredClone(inheritedStage) : undefined }))} />
            {node.stage && <StageEditor stage={node.stage} ambiance={scene.ambiance} onChange={(stage) => onChange({ ...node, stage })} />}
          </div>
        </Fold>
      </div>
    </li>
  );
}
