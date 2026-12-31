"use client";

import { useEffect, useState } from "react";
import { EmptyState } from "@/components/ui/empty-state";
import { Icon } from "@/components/ui/icon";
import { ambianceLabels } from "@/config/labels";
import type { Id } from "@/domain/common";
import type { Ambiance, ChapterScript, Scene, Stage } from "@/engine/narrative/types";
import { cn } from "@/lib/cn";
import { pluralize } from "@/lib/format";
import { buildSceneGraph, graphIssueLabels } from "@/studio/graph";
import * as edit from "@/studio/script";
import { AssetField } from "../media";
import { Btn, Check, IconBtn, MoveButtons, optionsOf, Panel, Select, SelectInput, TextArea, TextInput, useFeedback } from "../ui";
import { newChapter } from "./chapter-helpers";
import { useEditor, withOptional } from "./editor-context";
import { EffectsEditor, nodeTypeLabels, ScopeContext, useScope } from "./logic";
import { NodeEditor, nodeIcons } from "./node-editor";
import { SceneGraph } from "./scene-graph";
import { StageEditor } from "./stage-editor";
import { SceneDirection } from "./scene-direction";

const EMPTY_STAGE: Stage = { background: "", characters: [] };
const sceneIdForPreview = (script: ChapterScript, sceneId?: Id) => (sceneId && script.scenes[sceneId] ? sceneId : script.startSceneId);
const TYPES: edit.NodeType[] = ["dialogue", "choice", "branch", "end"];

function SceneSettings({ set }: { set: (s: Scene) => void }) {
  const { script, scene } = useScope();
  const opt = (p: Partial<Scene>) => set(withOptional(scene, p));
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 md:grid-cols-3">
        <TextInput label="Titre de la scène" value={scene.title} maxLength={120} onValue={(title) => set({ ...scene, title })} />
        <TextInput label="Lieu" placeholder="Marché central" value={scene.location ?? ""} maxLength={120} onValue={(location) => opt({ location })} />
        <SelectInput label="Ambiance" value={scene.ambiance ?? ""} options={[{ value: "", label: "Neutre" }, ...optionsOf(ambianceLabels)]} onValue={(v) => opt({ ambiance: (v || undefined) as Ambiance | undefined })} />
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <TextArea label="Description du décor" rows={2} value={scene.setting ?? ""} maxLength={1000} onValue={(setting) => opt({ setting })} />
        <AssetField label="Fond sonore" category="sounds" value={scene.audio} onChange={(audio) => opt({ audio })} />
      </div>
      <StageEditor stage={scene.stage ?? EMPTY_STAGE} ambiance={scene.ambiance} onChange={(stage) => set({ ...scene, stage })} />
      <SceneDirection focus="all" set={set} />
      <details className="rounded-xl border border-white/[0.07] p-3" open={!!(scene.locked || scene.pathId || scene.effects?.length)}>
        <summary className="cursor-pointer text-sm font-semibold text-cream-300">Accès et conséquences à l&apos;entrée</summary>
        <div className="mt-3 flex flex-col gap-3">
          <Check label="Scène verrouillée" hint="Accessible seulement après une conséquence « Débloquer une scène »." checked={!!scene.locked} onChange={(locked) => opt({ locked })} />
          <div className="grid gap-3 md:grid-cols-2">
            <TextInput label="Voie" placeholder="ex. alliance" value={scene.pathId ?? ""} maxLength={60} onValue={(pathId) => opt({ pathId })} />
            <SelectInput label="Scène de repli si inaccessible" value={scene.fallbackSceneId ?? ""} onValue={(fallbackSceneId) => opt({ fallbackSceneId })}
              options={[{ value: "", label: "Aucune" }, ...edit.orderedScenes(script).filter((s) => s.id !== scene.id).map((s) => ({ value: s.id, label: s.title }))]} />
          </div>
          <EffectsEditor title="Conséquences à l'entrée" effects={scene.effects} onChange={(effects) => opt({ effects })} />
        </div>
      </details>
    </div>
  );
}

function SceneWorkspace({ change, focus, onRemoved }: { change: (f: (s: ChapterScript) => ChapterScript) => void; focus?: Id; onRemoved: () => void }) {
  const { script, scene } = useScope();
  const { scripts } = useEditor();
  const { confirm } = useFeedback();
  const nodes = edit.orderedNodes(scene);
  // Les réglages s'ouvrent d'office pour une scène encore vierge.
  const [settings, setSettings] = useState(() => !focus && nodes.every((n) => n.type === "end" || (n.type === "dialogue" && !n.text)));
  const lost = edit.unreachableNodes(script);
  const editScene = (f: (s: Scene) => Scene) => change((s) => edit.updateScene(s, f(s.scenes[scene.id])));
  const isStart = script.startSceneId === scene.id;

  useEffect(() => {
    if (focus) document.getElementById(`node-${focus}`)?.scrollIntoView({ block: "center" });
  }, [focus]);

  const insert = (type: edit.NodeType, after?: Id) => {
    const result = edit.insertNode(scene, type, after);
    editScene(() => result.scene);
    requestAnimationFrame(() => {
      const el = document.getElementById(`node-${result.nodeId}`);
      el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      el?.querySelector<HTMLElement>("textarea, input")?.focus({ preventScroll: true });
    });
  };

  const removeScene = async () => {
    const used = edit.findUsages(scripts, { kind: "scene", id: scene.id });
    const ok = await confirm({
      title: "Supprimer cette scène ?", confirmLabel: "Supprimer",
      message: `« ${scene.title} » et ${pluralize(nodes.length, "bloc")} seront supprimés.${used.length ? ` Références depuis : ${used.map((s) => s.title).join(", ")}. Les liens directs mèneront à une fin de chapitre ; les conditions et conséquences liées resteront à corriger.` : ""}`,
    });
    if (ok) {
      change((s) => edit.removeScene(s, scene.id));
      onRemoved();
    }
  };

  const inherited = nodes.reduce<Stage[]>((list, _, i) => [...list, i === 0 ? (scene.stage ?? EMPTY_STAGE) : (nodes[i - 1].stage ?? list[i - 1])], []);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Panel>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" aria-expanded={settings} onClick={() => setSettings(!settings)} className="flex min-h-10 min-w-0 flex-1 items-center gap-2 text-left">
            <Icon name="chevronRight" className={cn("size-4 shrink-0 transition", settings && "rotate-90")} />
            <span className="min-w-0">
              <span className="block truncate font-display text-xl">{scene.title || "Scène sans titre"}</span>
              <span className="block text-xs text-cream-400">Réglages de la scène{scene.location ? ` · ${scene.location}` : ""}</span>
            </span>
          </button>
          {isStart ? <span className="rounded-full bg-malachite-400/15 px-2.5 py-1 text-xs text-malachite-300">Début du chapitre</span> : <Btn variant="ghost" onClick={() => change((s) => ({ ...s, startSceneId: scene.id }))}>Commencer ici</Btn>}
          <IconBtn icon="copy" label="Dupliquer la scène" onClick={() => { const r = edit.duplicateScene(script, scene.id); change(() => r.script); }} />
          <IconBtn icon="trash" danger label="Supprimer la scène" disabled={Object.keys(script.scenes).length === 1} onClick={() => void removeScene()} />
        </div>
        {settings && <div className="mt-4"><SceneSettings set={(s) => editScene(() => s)} /></div>}
      </Panel>

      <ol className="flex flex-col gap-3">
        {nodes.map((node, i) => (
            <NodeEditor key={node.id} node={node} index={i} count={nodes.length} unreachable={lost.has(`${scene.id}/${node.id}`)} highlighted={focus === node.id} inheritedStage={inherited[i]}
              onChange={(n) => editScene((s) => edit.updateNode(s, n))}
              onMove={(a, b) => editScene((s) => edit.moveNode(s, a, b))}
              onStart={() => editScene((s) => ({ ...s, startNodeId: node.id }))}
              onInsert={(t) => insert(t, node.id)}
              onRemove={async () => {
                const blank = node.type === "dialogue" && !node.text && !node.effects?.length;
                if (blank || (await confirm({ title: `Supprimer le bloc #${i + 1} ?`, message: "Les liens qui menaient à ce bloc seront redirigés vers sa suite.", confirmLabel: "Supprimer" }))) editScene((s) => edit.removeNode(s, node.id));
              }} />
        ))}
      </ol>
      <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-ink-800/95 p-2.5 shadow-xl backdrop-blur">
        <span className="px-1 text-xs font-semibold text-cream-400">Ajouter</span>
        {TYPES.map((t) => <Btn key={t} icon={nodeIcons[t]} variant={t === "dialogue" ? "primary" : "secondary"} onClick={() => insert(t)}>{nodeTypeLabels[t]}</Btn>)}
      </div>
    </div>
  );
}

export function ScriptTab({ focus = "scenario" }: { focus?: "scenario" | "dialogues" | "sons" | "transitions" }) {
  const { doc, update, updateChapter, updateScript, location, go, preview } = useEditor();
  const chapter = doc.chapters.find((c) => c.id === location.chapterId) ?? doc.chapters.find((c) => c.script) ?? doc.chapters[0];

  if (!chapter) {
    return <EmptyState icon="branch" title="Aucun chapitre" description="Créez un chapitre pour écrire votre scénario." action={<Btn variant="primary" icon="plus" onClick={() => update((d) => ({ ...d, chapters: [newChapter(d)] }))}>Créer le premier chapitre</Btn>} />;
  }

  const picker = (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <div className="min-w-56 flex-1 sm:max-w-sm">
        <Select aria-label="Chapitre" value={chapter.id} onValue={(chapterId) => go({ tab: "scenario", chapterId })}
          options={doc.chapters.map((c, i) => ({ value: c.id, label: `${i + 1}. ${c.title}${c.isAvailable ? "" : " (non jouable)"}` }))} />
      </div>
      {chapter.script && <Btn icon="eye" onClick={() => preview(chapter.id)}>Tester ce chapitre</Btn>}
      {chapter.script && sceneIdForPreview(chapter.script, location.sceneId) && <Btn icon="play" onClick={() => preview(chapter.id, sceneIdForPreview(chapter.script!, location.sceneId))}>Tester cette scène</Btn>}
    </div>
  );

  const script = chapter.script;
  if (!script) {
    return (
      <>
        {picker}
        <EmptyState icon="pen" title="Chapitre vide" description="Ce chapitre n'a pas encore de scénario." action={<Btn variant="primary" icon="plus" onClick={() => updateChapter(chapter.id, (c) => ({ ...c, script: edit.createScript(doc.id, c.id) }))}>Créer le scénario</Btn>} />
      </>
    );
  }

  const scenes = edit.orderedScenes(script);
  const scene = scenes.find((s) => s.id === location.sceneId) ?? script.scenes[script.startSceneId] ?? scenes[0];
  const change = (f: (s: ChapterScript) => ChapterScript) => updateScript(chapter.id, f);
  const open = (sceneId?: Id) => go({ tab: focus, chapterId: chapter.id, sceneId });
  const linear = edit.isLinear(script);
  const flagged = new Map<Id, string[]>();
  for (const issue of buildSceneGraph(script, doc.rules.endings).issues) {
    const labels = flagged.get(issue.sceneId) ?? [];
    const label = graphIssueLabels[issue.kind];
    if (!labels.includes(label)) labels.push(label);
    flagged.set(issue.sceneId, labels);
  }

  return (
    <>
      {picker}
      {focus === "scenario" && <div className="mb-4"><SceneGraph script={script} activeId={scene.id} onSelect={open} endings={doc.rules.endings} /></div>}
      <div className="grid items-start gap-4 lg:grid-cols-[16rem_1fr] xl:grid-cols-[18rem_1fr]">
        <nav aria-label="Scènes du chapitre" className="rounded-2xl border border-white/[0.07] bg-ink-900 p-2 lg:sticky lg:top-4">
          <p className="px-2 pt-1 pb-2 text-xs font-bold tracking-wider text-cream-400 uppercase">Scènes</p>
          <ol className="flex flex-col gap-0.5">
            {scenes.map((s, i) => (
              <li key={s.id} className={cn("flex items-center rounded-xl", s.id === scene.id ? "bg-white/10" : "hover:bg-white/5")}>
                <button type="button" aria-current={s.id === scene.id} onClick={() => open(s.id)} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 px-2 text-left text-sm">
                  <span className="w-4 shrink-0 text-xs text-cream-400 tabular-nums">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate font-semibold">{s.title || "Sans titre"}</span>
                  {s.id === script.startSceneId && <Icon name="play" className="size-3 shrink-0 text-malachite-300" />}
                  {s.locked && <Icon name="lock" className="size-3.5 shrink-0 text-gold-300" />}
                  {flagged.has(s.id) && <span className="size-1.5 shrink-0 rounded-full bg-sun-400" title={flagged.get(s.id)!.join(", ")} />}
                </button>
                <MoveButtons index={i} count={scenes.length} label={`la scène ${s.title}`} onMove={(a, b) => { change((x) => edit.moveScene(x, a, b)); open(scene.id); }} />
              </li>
            ))}
          </ol>
          <Btn icon="plus" className="mt-2 w-full" onClick={() => { const r = edit.addScene(script); change(() => r.script); open(r.sceneId); }}>Ajouter une scène</Btn>
          {edit.sceneIssues(script).length > 0 && (
            <ul className="mt-2 flex flex-col gap-1 px-2 text-xs text-gold-300">
              {edit.sceneIssues(script).slice(0, 6).map((issue, i) => (
                <li key={i}><button type="button" className="text-left underline" onClick={() => open(issue.sceneId)}>{script.scenes[issue.sceneId]?.title} : {issue.message}</button></li>
              ))}
            </ul>
          )}
          {scenes.length > 1 && (
            <p className="px-2 pt-2 pb-1 text-xs leading-relaxed text-cream-400">
              {linear ? "Lecture linéaire : déplacer une scène modifie l'enchaînement." : "Chapitre à embranchements : l'ordre sert au classement, la lecture suit les liens."}
            </p>
          )}
        </nav>
        <ScopeContext value={{ doc, script, scene }}>
          {(focus === "sons" || focus === "transitions") ? (
            <Panel title={focus === "sons" ? "Sons de la scène" : "Transitions et animations"}>
              <SceneDirection focus={focus} set={(next) => change((s) => edit.updateScene(s, next))} />
            </Panel>
          ) : (
            <SceneWorkspace key={`${chapter.id}/${scene.id}`} change={change} focus={location.nodeId} onRemoved={() => open(undefined)} />
          )}
        </ScopeContext>
      </div>
    </>
  );
}
