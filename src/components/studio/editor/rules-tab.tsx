"use client";

import { endingKindLabels } from "@/config/labels";
import type { Ending, EndingKind } from "@/engine/narrative/types";
import type { StatDefinition } from "@/engine/stats";
import { randomId, type FlagDefinition } from "@/studio/model";
import { move, reachedEndings } from "@/studio/script";
import { Btn, Check, IconBtn, inputClass, MoveButtons, NumberField, NumberInput, optionsOf, Panel, SelectInput, TextArea, TextInput } from "../ui";
import { useEditor, useGuardedDelete, withOptional } from "./editor-context";

function StatsEditor({ title, description, kind, list, onChange, template }: {
  title: string; description: string; kind: "stat" | "relation"; list: StatDefinition[]; onChange: (l: StatDefinition[]) => void; template: Omit<StatDefinition, "id" | "label">;
}) {
  const guardedDelete = useGuardedDelete();
  const set = (id: string, next: StatDefinition) => onChange(list.map((s) => (s.id === id ? next : s)));
  return (
    <Panel title={title} description={description} action={<Btn icon="plus" onClick={() => onChange([...list, { id: `st-${randomId(6)}`, label: "Nouvelle statistique", ...template }])}>Ajouter</Btn>}>
      {list.length === 0 && <p className="text-sm text-cream-400">Aucune statistique définie.</p>}
      <ul className="flex flex-col gap-3">
        {list.map((s, i) => {
          const invalid = !(s.min < s.max && s.initial >= s.min && s.initial <= s.max);
          return (
            <li key={s.id} className="rounded-xl bg-ink-800/60 p-3">
              <div className="grid grid-cols-3 items-end gap-2 md:grid-cols-[1fr_5rem_5rem_5rem_auto]">
                <TextInput className="col-span-3 md:col-span-1" label="Nom" value={s.label} maxLength={40} onValue={(label) => set(s.id, { ...s, label })} />
                <NumberInput label="Min" value={s.min} onValue={(v) => set(s.id, { ...s, min: v ?? 0 })} />
                <NumberInput label="Max" value={s.max} onValue={(v) => set(s.id, { ...s, max: v ?? 0 })} />
                <NumberInput label="Départ" value={s.initial} onValue={(v) => set(s.id, { ...s, initial: v ?? 0 })} />
                <div className="col-span-3 flex justify-end md:col-span-1">
                  <MoveButtons index={i} count={list.length} label={s.label} onMove={(a, b) => onChange(move(list, a, b))} />
                  <IconBtn icon="trash" danger label={`Supprimer ${s.label}`} onClick={async () => { if (await guardedDelete({ kind, id: s.id }, s.label)) onChange(list.filter((x) => x.id !== s.id)); }} />
                </div>
              </div>
              {invalid && <p role="alert" className="mt-2 text-xs text-ember-300">Le minimum doit être inférieur au maximum et la valeur de départ comprise entre les deux.</p>}
              <Check label="Masquée pour le joueur" checked={!!s.hidden} onChange={(hidden) => set(s.id, withOptional(s, { hidden }))} />
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

export function RulesTab() {
  const { doc, patchRules, scripts } = useEditor();
  const guardedDelete = useGuardedDelete();
  const { stats, relationshipStats, initialRelationships, endings, flags } = doc.rules;
  const reached = reachedEndings(scripts);
  const others = doc.characters.filter((c) => !c.isPlayable || initialRelationships[c.id]);

  const setRelation = (characterId: string, stat: string, value: number | undefined) =>
    patchRules((r) => {
      const values = { ...r.initialRelationships[characterId] };
      if (value === undefined) delete values[stat];
      else values[stat] = value;
      const next = { ...r.initialRelationships, [characterId]: values };
      if (!Object.keys(values).length) delete next[characterId];
      return { initialRelationships: next };
    });

  const setRelationStats = (list: StatDefinition[]) =>
    patchRules((r) => {
      const kept = Object.entries(r.initialRelationships)
        .map(([id, values]) => [id, Object.fromEntries(Object.entries(values).filter(([k]) => list.some((s) => s.id === k)))] as const)
        .filter(([, values]) => Object.keys(values).length);
      return { relationshipStats: list, initialRelationships: Object.fromEntries(kept) };
    });

  const setFlag = (id: string, p: Partial<FlagDefinition>) => patchRules((r) => ({ flags: r.flags.map((f) => (f.id === id ? { ...f, ...p } : f)) }));
  const setEnding = (id: string, p: Partial<Ending>) => patchRules((r) => ({ endings: r.endings.map((e) => (e.id === id ? { ...e, ...p } : e)) }));

  return (
    <div className="grid items-start gap-5 xl:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-5">
        <StatsEditor title="Statistiques du joueur" description="Valeurs numériques : audace, indices, argent…" kind="stat" list={stats} template={{ min: 0, max: 20, initial: 0 }} onChange={(l) => patchRules(() => ({ stats: l }))} />
        <Panel title="Variables" description="Informations vrai ou faux mémorisées pendant la partie (fausses au départ)."
          action={<Btn icon="plus" onClick={() => patchRules((r) => ({ flags: [...r.flags, { id: `v-${randomId(6)}`, label: `Variable ${r.flags.length + 1}` }] }))}>Ajouter</Btn>}>
          {flags.length === 0 && <p className="text-sm text-cream-400">Aucune variable définie.</p>}
          <ul className="flex flex-col gap-2">
            {flags.map((f) => (
              <li key={f.id} className="flex items-center gap-2">
                <input aria-label="Nom de la variable" className={inputClass} value={f.label} maxLength={60} onChange={(e) => setFlag(f.id, { label: e.target.value })} />
                <IconBtn icon="trash" danger label={`Supprimer ${f.label}`} onClick={async () => { if (await guardedDelete({ kind: "flag", id: f.id }, f.label)) patchRules((r) => ({ flags: r.flags.filter((x) => x.id !== f.id) })); }} />
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Fins" description="Reliez chaque fin à un chemin dans l'onglet Scénario."
          action={<Btn icon="plus" onClick={() => patchRules((r) => ({ endings: [...r.endings, { id: `f-${randomId(6)}`, title: `Fin ${r.endings.length + 1}`, text: "", kind: "neutral" }] }))}>Ajouter une fin</Btn>}>
          {endings.length === 0 && <p className="text-sm text-cream-400">Aucune fin définie.</p>}
          <ul className="flex flex-col gap-3">
            {endings.map((e) => (
              <li key={e.id} className="flex flex-col gap-3 rounded-xl bg-ink-800/60 p-3">
                <div className="flex flex-wrap items-end gap-2">
                  <TextInput className="min-w-40 flex-1" label="Titre" value={e.title} maxLength={120} onValue={(title) => setEnding(e.id, { title })} />
                  <SelectInput className="w-44" label="Type" value={e.kind} options={optionsOf(endingKindLabels)} onValue={(kind) => setEnding(e.id, { kind: kind as EndingKind })} />
                  <IconBtn icon="trash" danger label={`Supprimer ${e.title}`} onClick={async () => { if (await guardedDelete({ kind: "ending", id: e.id }, e.title)) patchRules((r) => ({ endings: r.endings.filter((x) => x.id !== e.id) })); }} />
                </div>
                <TextArea label="Texte de conclusion" rows={2} value={e.text} maxLength={1000} onValue={(text) => setEnding(e.id, { text })} />
                {!reached.has(e.id) && <p className="text-xs text-gold-300">Aucun chemin ne mène encore à cette fin.</p>}
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <div className="flex min-w-0 flex-col gap-5">
        <StatsEditor title="Dimensions des relations" description="Suivies pour chaque personnage. La première sert par défaut." kind="relation" list={relationshipStats} template={{ min: -100, max: 100, initial: 0 }} onChange={setRelationStats} />
        <Panel title="Relations de départ" description="Laissez vide pour utiliser la valeur de départ de la dimension.">
          {!others.length || !relationshipStats.length ? (
            <p className="text-sm text-cream-400">Ajoutez des personnages secondaires et des dimensions pour régler les relations.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr><th className="p-1.5 text-left text-xs text-cream-400">Personnage</th>{relationshipStats.map((s) => <th key={s.id} className="p-1.5 text-left text-xs font-semibold text-cream-300">{s.label}</th>)}</tr></thead>
                <tbody>
                  {others.map((c) => (
                    <tr key={c.id}>
                      <th scope="row" className="p-1.5 text-left font-semibold">{c.name}</th>
                      {relationshipStats.map((s) => (
                        <td key={s.id} className="min-w-20 p-1.5">
                          <NumberField optional aria-label={`${s.label} avec ${c.name}`} min={s.min} max={s.max} placeholder={String(s.initial)} value={initialRelationships[c.id]?.[s.id]} onValue={(v) => setRelation(c.id, s.id, v)} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
