"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Id } from "@/domain/common";
import { knowledgeSourceLabels } from "@/config/labels";
import type { ChapterScript, Condition, Effect, KnowledgeSource, Scene, StoryNode, StoryVariableDefinition, Target } from "@/engine/narrative/types";
import type { StudioStory } from "@/studio/model";
import { collectPaths, orderedNodes, orderedScenes } from "@/studio/script";
import { IconBtn, inputClass, NumberField, optionsOf, Select, type Option } from "../ui";

export interface Scope {
  doc: StudioStory;
  script: ChapterScript;
  scene: Scene;
}
export const ScopeContext = createContext<Scope | null>(null);
export function useScope() {
  const s = useContext(ScopeContext);
  if (!s) throw new Error("ScopeContext manquant");
  return s;
}

export const nodeTypeLabels: Record<StoryNode["type"], string> = { dialogue: "Dialogue", choice: "Choix", branch: "Embranchement", end: "Fin" };

export function nodeSummary(node: StoryNode): string {
  const text = node.type === "dialogue" ? node.text : node.type === "choice" ? node.prompt : node.type === "end" ? (node.title ?? "") : "";
  return text.length > 40 ? `${text.slice(0, 40)}…` : text;
}

export function nodeLabel(scene: Scene, id: Id): string {
  const i = orderedNodes(scene).findIndex((n) => n.id === id);
  const node = scene.nodes[id];
  if (!node) return id;
  const summary = nodeSummary(node);
  return `#${i + 1} ${nodeTypeLabels[node.type]}${summary ? ` · ${summary}` : ""}`;
}

const encode = (t: Target) => (typeof t === "string" ? `n:${t}` : "endingId" in t ? `e:${t.endingId}` : `s:${JSON.stringify(t.nodeId ? [t.sceneId, t.nodeId] : [t.sceneId])}`);
function decode(v: string): Target {
  const body = v.slice(2);
  if (v.startsWith("n:")) return body;
  if (v.startsWith("e:")) return { endingId: body };
  const [sceneId, nodeId] = JSON.parse(body) as string[];
  return nodeId ? { sceneId, nodeId } : { sceneId };
}

export function TargetSelect({ value, onChange, label, selfId, empty }: { value: Target | undefined; onChange: (t: Target | undefined) => void; label: string; selfId?: Id; empty?: string }) {
  const { doc, script, scene } = useScope();
  const options: Option[] = [
    ...(empty ? [{ value: "", label: empty }] : []),
    ...orderedNodes(scene).filter((n) => n.id !== selfId || value === n.id).map((n) => ({ value: `n:${n.id}`, label: nodeLabel(scene, n.id), group: "Dans cette scène" })),
    ...orderedScenes(script).filter((s) => s.id !== scene.id).map((s) => ({ value: encode({ sceneId: s.id }), label: `Scène : ${s.title}`, group: "Autre scène" })),
    ...doc.rules.endings.map((e) => ({ value: `e:${e.id}`, label: `Fin : ${e.title}`, group: "Fin de l'histoire" })),
  ];
  const encoded = value === undefined ? "" : encode(value);
  if (value && typeof value === "object" && "sceneId" in value && value.nodeId && script.scenes[value.sceneId]) {
    const s = script.scenes[value.sceneId];
    options.push({ value: encoded, label: `Scène : ${s.title} › ${nodeLabel(s, value.nodeId)}`, group: "Autre scène" });
  }
  return <Select aria-label={label} value={encoded} options={options} onValue={(v) => onChange(v ? decode(v) : undefined)} />;
}

// --- Référentiels ------------------------------------------------------------

function useRefs() {
  const { doc, script } = useScope();
  const scripts = doc.chapters.flatMap((c) => c.script ?? []);
  const all = doc.chapters.flatMap((c, i) => (c.script ? orderedScenes(c.script).map((s) => ({ s, group: `Chapitre ${i + 1}` })) : []));
  const choices = doc.chapters.flatMap((c, i) =>
    c.script ? orderedScenes(c.script).flatMap((s) => orderedNodes(s).flatMap((n) => (n.type === "choice" ? n.choices.map((ch) => ({ value: JSON.stringify([c.id, n.id, ch.id]), label: `${n.prompt.slice(0, 25) || "Choix"} → ${ch.label || "…"}`, group: `Chapitre ${i + 1}` })) : []))) : []);
  const opt = (id: string, label: string): Option => ({ value: id, label: label || id });
  return {
    chapterId: script.chapterId,
    characters: doc.characters.map((c) => opt(c.id, c.name)),
    others: [...doc.characters.filter((c) => !c.isPlayable), ...doc.characters.filter((c) => c.isPlayable)].map((c) => opt(c.id, c.name)),
    stats: doc.rules.stats.map((s) => opt(s.id, s.label)),
    relations: doc.rules.relationshipStats.map((s) => opt(s.id, s.label)),
    flags: doc.rules.flags.map((f) => opt(f.id, f.label)),
    variableDefs: doc.rules.variables,
    variables: doc.rules.variables.map((v) => opt(v.id, v.label)),
    events: doc.rules.events.map((e) => opt(e.id, e.label)),
    facts: doc.rules.facts.map((f) => opt(f.id, f.label)),
    sources: optionsOf(knowledgeSourceLabels),
    endings: doc.rules.endings.map((e) => opt(e.id, e.title)),
    scenes: all.map(({ s, group }) => ({ ...opt(s.id, s.title), group })),
    locked: [...all.filter((a) => a.s.locked), ...all.filter((a) => !a.s.locked)].map(({ s, group }) => ({ ...opt(s.id, s.title), group })),
    paths: collectPaths(scripts).map((p) => opt(p, p)),
    choices,
  };
}
type Refs = ReturnType<typeof useRefs>;

type StudioEffectType = Effect["type"];
type StudioConditionType = Condition["type"];

const effectLabels: Record<StudioEffectType, string> = {
  relationship: "Relation", stat: "Statistique", set_flag: "Drapeau", set_variable: "Variable",
  record_event: "Événement", grant_knowledge: "Souvenir", unlock_scene: "Débloquer une scène",
  close_path: "Fermer une voie", trigger_ending: "Déclencher une fin",
};
const conditionLabels: Record<StudioConditionType, string> = {
  relationship: "Relation", stat: "Statistique", flag: "Drapeau", variable: "Variable",
  event_occurred: "Événement", knows: "Sait un fait", choice_made: "Choix précédent",
  scene_visited: "Scène visitée", scene_unlocked: "Scène débloquée", path_closed: "Voie fermée",
  any: "Au moins une de…", not: "Inverse de…",
};
const effectLabel = (type: Effect["type"]) => effectLabels[type] ?? type;
const conditionLabel = (type: Condition["type"]) => conditionLabels[type] ?? type;
const missing: Partial<Record<string, string>> = {
  relationship: "Relation (ajoutez un personnage)", stat: "Statistique (à créer dans Règles)",
  set_flag: "Drapeau (à créer dans Règles)", flag: "Drapeau (à créer dans Règles)",
  set_variable: "Variable (à créer dans Règles)", variable: "Variable (à créer dans Règles)",
  record_event: "Événement (à créer dans Règles)", event_occurred: "Événement (à créer dans Règles)",
  grant_knowledge: "Fait (à créer dans Règles)", knows: "Fait (à créer dans Règles)",
  close_path: "Voie (nommez-en une sur un choix)", path_closed: "Voie (nommez-en une sur un choix)",
  trigger_ending: "Fin (à créer dans Règles)", choice_made: "Choix précédent (aucun)",
};

function variableEffect(def: StoryVariableDefinition): Effect {
  if (def.kind === "number") return { type: "set_variable", variable: def.id, delta: 1 };
  return { type: "set_variable", variable: def.id, value: def.initial };
}

function variableCondition(def: StoryVariableDefinition): Condition {
  if (def.kind === "number") return { type: "variable", variable: def.id, min: typeof def.initial === "number" ? def.initial : 0 };
  if (def.kind === "boolean") return { type: "variable", variable: def.id, equals: true };
  return { type: "variable", variable: def.id, equals: typeof def.initial === "string" ? def.initial : "" };
}

function makeEffect(type: StudioEffectType, r: Refs): Effect | null {
  const first = (o: Option[]) => o[0]?.value;
  switch (type) {
    case "relationship": return first(r.others) && first(r.relations) ? { type, characterId: first(r.others), stat: first(r.relations), delta: 5 } : null;
    case "stat": return first(r.stats) ? { type, stat: first(r.stats), delta: 1 } : null;
    case "set_flag": return first(r.flags) ? { type, flag: first(r.flags), value: true } : null;
    case "set_variable": return r.variableDefs[0] ? variableEffect(r.variableDefs[0]) : null;
    case "record_event": return first(r.events) ? { type, eventId: first(r.events) } : null;
    case "grant_knowledge": return first(r.characters) && first(r.facts) ? { type, characterId: first(r.characters), factId: first(r.facts), source: "told" } : null;
    case "unlock_scene": return first(r.locked) ? { type, sceneId: first(r.locked) } : null;
    case "close_path": return first(r.paths) ? { type, pathId: first(r.paths) } : null;
    case "trigger_ending": return first(r.endings) ? { type, endingId: first(r.endings) } : null;
  }
}

function makeCondition(type: StudioConditionType, r: Refs): Condition | null {
  const first = (o: Option[]) => o[0]?.value;
  switch (type) {
    case "relationship": return first(r.others) && first(r.relations) ? { type, characterId: first(r.others), stat: first(r.relations), min: 10 } : null;
    case "stat": return first(r.stats) ? { type, stat: first(r.stats), min: 1 } : null;
    case "flag": return first(r.flags) ? { type, flag: first(r.flags), equals: true } : null;
    case "variable": return r.variableDefs[0] ? variableCondition(r.variableDefs[0]) : null;
    case "event_occurred": return first(r.events) ? { type, eventId: first(r.events) } : null;
    case "knows": return first(r.characters) && first(r.facts) ? { type, characterId: first(r.characters), factId: first(r.facts) } : null;
    case "scene_visited":
    case "scene_unlocked": return first(r.scenes) ? { type, sceneId: first(r.scenes) } : null;
    case "path_closed": return first(r.paths) ? { type, pathId: first(r.paths) } : null;
    case "choice_made": {
      if (!first(r.choices)) return null;
      const [chapterId, nodeId, choiceId] = JSON.parse(first(r.choices)) as string[];
      return { type, chapterId, nodeId, choiceId };
    }
    case "any": return { type, conditions: [] };
    case "not": {
      const inner = (["flag", "stat", "relationship", "scene_visited", "variable", "event_occurred", "knows"] as const).map((t) => makeCondition(t, r)).find(Boolean);
      return inner ? { type, condition: inner } : null;
    }
  }
}

function AddSelect<T extends string, V>({ label, labels, make, onAdd }: { label: string; labels: Record<T, string>; make: (t: T) => V | null; onAdd: (v: V) => void }) {
  return (
    <select aria-label={label} value="" className={`${inputClass} max-w-60 border-dashed text-cream-300 [&>option]:bg-ink-900`}
      onChange={(e) => { const v = make(e.target.value as T); if (v) onAdd(v); }}>
      <option value="">+ {label}</option>
      {optionsOf(labels).map((o) => {
        const ok = make(o.value as T) !== null;
        return <option key={o.value} value={o.value} disabled={!ok}>{ok ? o.label : (missing[o.value] ?? o.label)}</option>;
      })}
    </select>
  );
}

const Cell = ({ children, w = "min-w-32 flex-1" }: { children: ReactNode; w?: string }) => <div className={w}>{children}</div>;
const Tag = ({ children }: { children: ReactNode }) => <span className="shrink-0 text-xs font-semibold text-cream-400">{children}</span>;

function BoolSelect({ value, onChange, yes, no }: { value: boolean; onChange: (v: boolean) => void; yes: string; no: string }) {
  return <Cell w="w-32"><Select aria-label="Valeur" value={String(value)} onValue={(v) => onChange(v === "true")} options={[{ value: "true", label: yes }, { value: "false", label: no }]} /></Cell>;
}

function Row({ children, onRemove, label }: { children: ReactNode; onRemove?: () => void; label: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl bg-ink-950/50 p-2">
      <Tag>{label}</Tag>
      {children}
      {onRemove && <IconBtn icon="close" label={`Retirer : ${label}`} onClick={onRemove} />}
    </div>
  );
}

export function EffectsEditor({ effects = [], onChange, title = "Conséquences" }: { effects?: Effect[]; onChange: (e: Effect[]) => void; title?: string }) {
  const r = useRefs();
  const set = (i: number, e: Effect) => onChange(effects.map((x, n) => (n === i ? e : x)));
  return (
    <div className="flex flex-col gap-2" role="group" aria-label={title}>
      <p className="text-xs font-semibold text-cream-300">{title}</p>
      {effects.map((e, i) => (
        <Row key={i} label={effectLabel(e.type)} onRemove={() => onChange(effects.filter((_, n) => n !== i))}>
          {e.type === "relationship" && (
            <>
              <Cell><Select aria-label="Personnage" value={e.characterId} options={r.characters} onValue={(characterId) => set(i, { ...e, characterId })} /></Cell>
              <Cell><Select aria-label="Dimension" value={e.stat ?? r.relations[0]?.value ?? ""} options={r.relations} onValue={(stat) => set(i, { ...e, stat })} /></Cell>
              <Cell w="w-20"><NumberField aria-label="Variation" value={e.delta} onValue={(v) => set(i, { ...e, delta: v ?? 0 })} /></Cell>
            </>
          )}
          {e.type === "stat" && (
            <>
              <Cell><Select aria-label="Statistique" value={e.stat} options={r.stats} onValue={(stat) => set(i, { ...e, stat })} /></Cell>
              <Cell w="w-32"><Select aria-label="Opération" value={e.value !== undefined ? "set" : "add"} options={[{ value: "add", label: "Ajouter" }, { value: "set", label: "Fixer à" }]}
                onValue={(m) => set(i, m === "set" ? { type: "stat", stat: e.stat, value: e.delta ?? 0 } : { type: "stat", stat: e.stat, delta: e.value ?? 0 })} /></Cell>
              <Cell w="w-20"><NumberField aria-label="Valeur" value={e.value ?? e.delta} onValue={(v) => set(i, e.value !== undefined ? { type: "stat", stat: e.stat, value: v ?? 0 } : { type: "stat", stat: e.stat, delta: v ?? 0 })} /></Cell>
            </>
          )}
          {e.type === "set_flag" && (
            <>
              <Cell><Select aria-label="Drapeau" value={e.flag} options={r.flags} onValue={(flag) => set(i, { ...e, flag })} /></Cell>
              <BoolSelect value={e.value} onChange={(value) => set(i, { ...e, value })} yes="Vrai" no="Faux" />
            </>
          )}
          {e.type === "set_variable" && (() => {
            const def = r.variableDefs.find((v) => v.id === e.variable);
            return (
              <>
                <Cell><Select aria-label="Variable" value={e.variable} options={r.variables} onValue={(variable) => {
                  const next = r.variableDefs.find((v) => v.id === variable);
                  set(i, next ? variableEffect(next) : { ...e, variable });
                }} /></Cell>
                {def?.kind === "number" && (
                  <>
                    <Cell w="w-32"><Select aria-label="Opération" value={e.value !== undefined ? "set" : "add"} options={[{ value: "add", label: "Ajouter" }, { value: "set", label: "Fixer à" }]}
                      onValue={(m) => set(i, m === "set" ? { type: "set_variable", variable: e.variable, value: typeof e.delta === "number" ? e.delta : 0 } : { type: "set_variable", variable: e.variable, delta: typeof e.value === "number" ? e.value : 0 })} /></Cell>
                    <Cell w="w-20"><NumberField aria-label="Valeur" value={typeof (e.value ?? e.delta) === "number" ? (e.value as number | undefined) ?? e.delta : 0} onValue={(v) => set(i, e.value !== undefined ? { type: "set_variable", variable: e.variable, value: v ?? 0 } : { type: "set_variable", variable: e.variable, delta: v ?? 0 })} /></Cell>
                  </>
                )}
                {def?.kind === "boolean" && <BoolSelect value={e.value === true} onChange={(value) => set(i, { type: "set_variable", variable: e.variable, value })} yes="Vrai" no="Faux" />}
                {def?.kind === "text" && (
                  <Cell><input aria-label="Valeur" className={inputClass} value={typeof e.value === "string" ? e.value : ""} maxLength={120} onChange={(ev) => set(i, { type: "set_variable", variable: e.variable, value: ev.target.value })} /></Cell>
                )}
              </>
            );
          })()}
          {e.type === "record_event" && <Cell><Select aria-label="Événement" value={e.eventId} options={r.events} onValue={(eventId) => set(i, { ...e, eventId })} /></Cell>}
          {e.type === "grant_knowledge" && (
            <>
              <Cell><Select aria-label="Personnage" value={e.characterId} options={r.characters} onValue={(characterId) => set(i, { ...e, characterId })} /></Cell>
              <Cell><Select aria-label="Fait" value={e.factId} options={r.facts} onValue={(factId) => set(i, { ...e, factId })} /></Cell>
              <Cell><Select aria-label="Source" value={e.source} options={r.sources} onValue={(source) => set(i, { ...e, source: source as KnowledgeSource })} /></Cell>
            </>
          )}
          {e.type === "unlock_scene" && <Cell><Select aria-label="Scène" value={e.sceneId} options={r.scenes} onValue={(sceneId) => set(i, { ...e, sceneId })} /></Cell>}
          {e.type === "close_path" && <Cell><Select aria-label="Voie" value={e.pathId} options={r.paths} onValue={(pathId) => set(i, { ...e, pathId })} /></Cell>}
          {e.type === "trigger_ending" && <Cell><Select aria-label="Fin" value={e.endingId} options={r.endings} onValue={(endingId) => set(i, { ...e, endingId })} /></Cell>}
        </Row>
      ))}
      <AddSelect label="Ajouter une conséquence" labels={effectLabels} make={(t) => makeEffect(t, r)} onAdd={(e) => onChange([...effects, e])} />
    </div>
  );
}

function Range<T extends { min?: number; max?: number }>({ c, onChange }: { c: T; onChange: (c: T) => void }) {
  const set = (k: "min" | "max", v: number | undefined) => {
    const next = { ...c };
    if (v === undefined) delete next[k];
    else next[k] = v;
    onChange(next);
  };
  return (
    <>
      <Cell w="w-20"><NumberField optional aria-label="Minimum" placeholder="Min" title="Minimum" value={c.min} onValue={(v) => set("min", v)} /></Cell>
      <Cell w="w-20"><NumberField optional aria-label="Maximum" placeholder="Max" title="Maximum" value={c.max} onValue={(v) => set("max", v)} /></Cell>
    </>
  );
}

function ConditionRow({ c, onChange, onRemove }: { c: Condition; onChange: (c: Condition) => void; onRemove?: () => void }) {
  const r = useRefs();
  if (c.type === "any" || c.type === "not") {
    return (
      <div className="rounded-xl border border-lagoon-400/25 p-2.5">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold text-lagoon-300">{c.type === "any" ? "Au moins une de ces conditions" : "Cette condition n'est pas remplie"}</span>
          {onRemove && <IconBtn icon="close" label="Retirer ce groupe" onClick={onRemove} />}
        </div>
        {c.type === "any" ? <ConditionList conditions={c.conditions} onChange={(conditions) => onChange({ ...c, conditions })} /> : <ConditionRow c={c.condition} onChange={(condition) => onChange({ ...c, condition })} />}
      </div>
    );
  }
  return (
    <Row label={conditionLabel(c.type)} onRemove={onRemove}>
      {c.type === "relationship" && (
        <>
          <Cell><Select aria-label="Personnage" value={c.characterId} options={r.characters} onValue={(characterId) => onChange({ ...c, characterId })} /></Cell>
          <Cell><Select aria-label="Dimension" value={c.stat ?? r.relations[0]?.value ?? ""} options={r.relations} onValue={(stat) => onChange({ ...c, stat })} /></Cell>
          <Range c={c} onChange={onChange} />
        </>
      )}
      {c.type === "stat" && (
        <>
          <Cell><Select aria-label="Statistique" value={c.stat} options={r.stats} onValue={(stat) => onChange({ ...c, stat })} /></Cell>
          <Range c={c} onChange={onChange} />
        </>
      )}
      {c.type === "flag" && (
        <>
          <Cell><Select aria-label="Drapeau" value={c.flag} options={r.flags} onValue={(flag) => onChange({ ...c, flag })} /></Cell>
          <BoolSelect value={c.equals} onChange={(equals) => onChange({ ...c, equals })} yes="Vrai" no="Faux" />
        </>
      )}
      {c.type === "variable" && (() => {
        const def = r.variableDefs.find((v) => v.id === c.variable);
        return (
          <>
            <Cell><Select aria-label="Variable" value={c.variable} options={r.variables} onValue={(variable) => {
              const next = r.variableDefs.find((v) => v.id === variable);
              onChange(next ? variableCondition(next) : { ...c, variable });
            }} /></Cell>
            {def?.kind === "number" && <Range c={c} onChange={onChange} />}
            {def?.kind === "boolean" && <BoolSelect value={c.equals !== false} onChange={(equals) => onChange({ ...c, equals })} yes="Vrai" no="Faux" />}
            {def?.kind === "text" && (
              <Cell><input aria-label="Valeur" className={inputClass} value={typeof c.equals === "string" ? c.equals : ""} maxLength={120} onChange={(e) => onChange({ ...c, equals: e.target.value })} /></Cell>
            )}
          </>
        );
      })()}
      {c.type === "event_occurred" && (
        <>
          <Cell><Select aria-label="Événement" value={c.eventId} options={r.events} onValue={(eventId) => onChange({ ...c, eventId })} /></Cell>
          <BoolSelect value={c.equals ?? true} onChange={(equals) => onChange({ ...c, equals })} yes="Survenu" no="Pas survenu" />
        </>
      )}
      {c.type === "knows" && (
        <>
          <Cell><Select aria-label="Personnage" value={c.characterId} options={r.characters} onValue={(characterId) => onChange({ ...c, characterId })} /></Cell>
          <Cell><Select aria-label="Fait" value={c.factId} options={r.facts} onValue={(factId) => onChange({ ...c, factId })} /></Cell>
          <Cell><Select aria-label="Source" value={c.source ?? ""} options={[{ value: "", label: "N'importe" }, ...r.sources]} onValue={(source) => {
            if (source) onChange({ ...c, source: source as KnowledgeSource });
            else {
              const next = { ...c };
              delete next.source;
              onChange(next);
            }
          }} /></Cell>
          <BoolSelect value={c.equals ?? true} onChange={(equals) => onChange({ ...c, equals })} yes="Sait" no="Ignore" />
        </>
      )}
      {(c.type === "scene_visited" || c.type === "scene_unlocked") && (
        <>
          <Cell><Select aria-label="Scène" value={c.sceneId} options={r.scenes} onValue={(sceneId) => onChange({ ...c, sceneId })} /></Cell>
          <BoolSelect value={c.equals ?? true} onChange={(equals) => onChange({ ...c, equals })} yes="Oui" no="Non" />
        </>
      )}
      {c.type === "path_closed" && (
        <>
          <Cell><Select aria-label="Voie" value={c.pathId} options={r.paths} onValue={(pathId) => onChange({ ...c, pathId })} /></Cell>
          <BoolSelect value={c.equals ?? true} onChange={(equals) => onChange({ ...c, equals })} yes="Oui" no="Non" />
        </>
      )}
      {c.type === "choice_made" && (
        <>
          <Cell w="min-w-48 flex-1"><Select aria-label="Choix" value={JSON.stringify([c.chapterId ?? r.chapterId, c.nodeId, c.choiceId])} options={r.choices}
            onValue={(v) => { const [chapterId, nodeId, choiceId] = JSON.parse(v) as string[]; onChange({ ...c, chapterId, nodeId, choiceId }); }} /></Cell>
          <BoolSelect value={c.equals ?? true} onChange={(equals) => onChange({ ...c, equals })} yes="Fait" no="Pas fait" />
        </>
      )}
    </Row>
  );
}

function ConditionList({ conditions, onChange }: { conditions: Condition[]; onChange: (c: Condition[]) => void }) {
  const r = useRefs();
  return (
    <div className="flex flex-col gap-2">
      {conditions.map((c, i) => (
        <ConditionRow key={i} c={c} onChange={(next) => onChange(conditions.map((x, n) => (n === i ? next : x)))} onRemove={() => onChange(conditions.filter((_, n) => n !== i))} />
      ))}
      <AddSelect label="Ajouter une condition" labels={conditionLabels} make={(t) => makeCondition(t, r)} onAdd={(c) => onChange([...conditions, c])} />
    </div>
  );
}

export function ConditionsEditor({ conditions = [], onChange, title = "Conditions d'apparition" }: { conditions?: Condition[]; onChange: (c: Condition[]) => void; title?: string }) {
  return (
    <div role="group" aria-label={title}>
      <p className="mb-2 text-xs font-semibold text-cream-300">{title}{conditions.length > 1 && <span className="font-normal text-cream-400"> · toutes requises</span>}</p>
      <ConditionList conditions={conditions} onChange={onChange} />
    </div>
  );
}
