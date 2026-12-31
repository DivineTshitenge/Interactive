"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { StoryReader } from "@/components/reader/story-reader";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { studioRoutes } from "@/config/site";
import { knowledgeSourceLabels } from "@/config/labels";
import { clampVariable } from "@/engine/memory";
import type { Consequences, KnowledgeSource, StoryNarrative } from "@/engine/narrative/types";
import type { StoryProgress } from "@/engine/progression";
import { getAffinity, initialRelationships } from "@/engine/relationships";
import { clampStat, getStat } from "@/engine/stats";
import { buildCast } from "@/engine/wardrobe/cast";
import { fromBundledStory, toStory, type StudioStory } from "@/studio/model";
import { createPreviewStore, PREVIEW_PLAYER_ID, startPreview } from "@/studio/preview";
import { collectFlags } from "@/studio/script";
import { checkPreview, previewNarrative } from "@/studio/validation";
import { useStudio } from "./context";
import { IssueList, issueLocation } from "./editor/publication-tab";
import { Btn, Check, Loaded, Modal, NumberInput, Panel, SelectInput, TextInput, useResource } from "./ui";

const Frame = ({ children }: { children: ReactNode }) => <main className="grid min-h-dvh place-items-center p-5"><div className="w-full max-w-2xl">{children}</div></main>;

/** Aperçu d'une histoire du Studio. Le brouillon est chargé par une fonction réservée aux administrateurs. */
export function StudioPreview() {
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const chapterId = params.get("chapitre");
  const sceneId = params.get("scene");
  const nodeId = params.get("bloc");
  const { studio, bundled } = useStudio();
  const resource = useResource(useCallback(async () => {
    const entry = bundled.find((b) => b.story.id === id);
    return (await studio.getStory(id)) ?? (entry ? fromBundledStory(entry.story, entry.narrative) : null);
  }, [studio, bundled, id]));

  if (resource.data) return <Preview key={`${resource.data.id}/${chapterId}/${sceneId}/${nodeId}`} doc={resource.data} requested={chapterId} sceneId={sceneId} nodeId={nodeId} />;
  return (
    <Frame>
      <Loaded resource={resource}>
        {() => <EmptyState icon="stories" title="Histoire introuvable" description="Cette histoire n'existe pas ou a été supprimée." action={<ButtonLink href={studioRoutes.stories} size="sm">Retour aux histoires</ButtonLink>} />}
      </Loaded>
    </Frame>
  );
}

/** `whole` : aperçu de l'histoire entière, qui doit être complète. */
type Setup = { chapterId: string; carryOver: Partial<Consequences>; whole?: boolean; sceneId?: string; nodeId?: string };
type Session = { n: number; setup: Setup; narrative: StoryNarrative; initial: StoryProgress; store: ReturnType<typeof createPreviewStore> };

const scopeOf = (s: Setup) => (s.whole ? null : s.chapterId);

function open(doc: StudioStory, setup: Setup, n: number): Session | null {
  const narrative = previewNarrative(doc, scopeOf(setup));
  if (checkPreview(doc, narrative, scopeOf(setup)).some((i) => i.level === "error")) return null;
  try {
    return { n, setup, narrative, store: createPreviewStore(), initial: startPreview(narrative, new Date().toISOString(), setup.chapterId, setup.carryOver, setup.sceneId, setup.nodeId) };
  } catch {
    return null;
  }
}

function Preview({ doc, requested, sceneId, nodeId }: { doc: StudioStory; requested: string | null; sceneId: string | null; nodeId: string | null }) {
  const { wardrobe } = useStudio();
  const router = useRouter();
  const story = useMemo(() => toStory(doc), [doc]);
  const cast = useMemo(() => buildCast(story.characters, wardrobe), [story, wardrobe]);
  const [first] = useState<Setup>(() => {
    const chosen = doc.chapters.find((c) => c.id === requested && c.script)?.id;
    const chapter = chosen ?? doc.chapters.find((c) => c.script && sceneId && c.script.scenes[sceneId])?.id ?? previewNarrative(doc).chapters[0]?.chapterId ?? "";
    return { chapterId: chapter, carryOver: {}, whole: !chosen && !sceneId, sceneId: sceneId ?? undefined, nodeId: nodeId ?? undefined };
  });
  const [session, setSession] = useState(() => open(doc, first, 0));
  const [setup, setSetup] = useState(first);
  const [settings, setSettings] = useState(false);
  const exitHref = studioRoutes.story(doc.id, setup.chapterId ? { onglet: "scenario", chapitre: setup.chapterId } : { onglet: "chapitres" });

  const launch = (next: Setup) => {
    setSetup(next);
    setSession(open(doc, next, (session?.n ?? 0) + 1));
    setSettings(false);
  };

  if (!session) {
    const issues = checkPreview(doc, previewNarrative(doc, scopeOf(setup)), scopeOf(setup)).filter((i) => i.level === "error");
    return (
      <Frame>
        <Panel title="Aperçu impossible" description={issues.length ? `Corrigez ces points de « ${doc.title} » avant de lancer l'aperçu.` : "Ce chapitre ne peut pas démarrer avec ces valeurs de départ."}>
          <IssueList issues={issues} onOpen={(i) => {
            const at = issueLocation(i);
            router.push(studioRoutes.story(doc.id, { onglet: at.chapterId ? at.tab : "chapitres", chapitre: at.chapterId, scene: at.sceneId, bloc: at.nodeId }));
          }} />
          <div className="mt-4 flex flex-wrap gap-2">
            <ButtonLink size="sm" href={exitHref}>Retour à l&apos;éditeur</ButtonLink>
            {Object.keys(setup.carryOver).length > 0 && <Btn onClick={() => launch({ ...setup, carryOver: {} })}>Réinitialiser les valeurs</Btn>}
            {doc.chapters.map((c, i) => c.script && (setup.whole || c.id !== setup.chapterId) && <Btn key={c.id} variant="ghost" onClick={() => launch({ chapterId: c.id, carryOver: {} })}>Tester le chapitre {i + 1}</Btn>)}
          </div>
        </Panel>
      </Frame>
    );
  }

  return (
    <>
      <StoryReader key={session.n} narrative={session.narrative} chapters={story.chapters} cast={cast} storyTitle={story.title} fallbackBackground={story.backdropAsset}
        exitHref={exitHref} isPreview={false} catalog={wardrobe} playerId={PREVIEW_PLAYER_ID} initial={session.initial} initialRevision={0}
        previewStore={session.store} onReload={() => launch(session.setup)} onPreviewSettings={() => setSettings(true)} />
      {settings && <Settings doc={doc} initial={session.setup} onClose={() => setSettings(false)} onLaunch={launch} />}
    </>
  );
}

function Settings({ doc, initial, onClose, onLaunch }: { doc: StudioStory; initial: Setup; onClose: () => void; onLaunch: (s: Setup) => void }) {
  const [chapterId, setChapter] = useState(initial.chapterId);
  const [carry, setCarry] = useState<Partial<Consequences>>(initial.carryOver);
  const { stats, relationshipStats, initialRelationships: base, variables, events, facts } = doc.rules;
  const relations = { ...initialRelationships(relationshipStats, base), ...carry.relationships };
  const flags = [...new Set([...doc.rules.flags.map((f) => f.id), ...collectFlags(doc.chapters.flatMap((c) => c.script ?? []))])];
  const locked = doc.chapters.flatMap((c) => Object.values(c.script?.scenes ?? {})).filter((s) => s.locked);
  const characters = doc.characters.filter((c) => !c.isPlayable || base[c.id]);
  const setKnowledge = (characterId: string, factId: string, source: string) => {
    const rest = (carry.knowledge ?? []).filter((k) => !(k.characterId === characterId && k.factId === factId));
    setCarry({ ...carry, knowledge: source ? [...rest, { characterId, factId, source: source as KnowledgeSource }] : rest });
  };

  return (
    <Modal wide title="Réglages de l'aperçu" onClose={onClose} footer={
      <>
        <Btn variant="ghost" onClick={() => setCarry({})}>Valeurs par défaut</Btn>
        <Btn variant="primary" icon="play" onClick={() => onLaunch({ chapterId, carryOver: carry, whole: initial.whole && chapterId === initial.chapterId })}>Relancer l&apos;aperçu</Btn>
      </>
    }>
      <div className="flex flex-col gap-5">
        <SelectInput label="Chapitre de départ" value={chapterId} onValue={setChapter}
          options={doc.chapters.flatMap((c, i) => (c.script ? [{ value: c.id, label: `${i + 1}. ${c.title}${c.isAvailable ? "" : " (non jouable)"}` }] : []))} />
        {stats.length > 0 && (
          <fieldset className="grid gap-3 sm:grid-cols-3">
            <legend className="mb-2 text-sm font-semibold">Statistiques</legend>
            {stats.map((s) => <NumberInput key={s.id} label={`${s.label} (${s.min} à ${s.max})`} min={s.min} max={s.max} fallback={s.initial} value={getStat(carry.stats, s)} onValue={(v = s.initial) => setCarry({ ...carry, stats: { ...carry.stats, [s.id]: clampStat(s, v) } })} />)}
          </fieldset>
        )}
        {flags.length > 0 && (
          <fieldset>
            <legend className="text-sm font-semibold">Drapeaux</legend>
            <div className="grid gap-x-4 sm:grid-cols-2">
              {flags.map((f) => <Check key={f} label={doc.rules.flags.find((x) => x.id === f)?.label || f} checked={!!carry.flags?.[f]} onChange={(v) => setCarry({ ...carry, flags: { ...carry.flags, [f]: v } })} />)}
            </div>
          </fieldset>
        )}
        {variables.length > 0 && (
          <fieldset className="grid gap-3 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-semibold">Variables d&apos;histoire</legend>
            {variables.map((v) => (
              v.kind === "boolean" ? (
                <Check key={v.id} label={v.label} checked={carry.variables?.[v.id] === true || (carry.variables?.[v.id] === undefined && v.initial === true)}
                  onChange={(on) => setCarry({ ...carry, variables: { ...carry.variables, [v.id]: on } })} />
              ) : v.kind === "number" ? (
                <NumberInput key={v.id} label={`${v.label}${v.min !== undefined || v.max !== undefined ? ` (${v.min ?? "–"} à ${v.max ?? "–"})` : ""}`} min={v.min} max={v.max}
                  fallback={typeof v.initial === "number" ? v.initial : 0}
                  value={typeof carry.variables?.[v.id] === "number" ? carry.variables[v.id] as number : typeof v.initial === "number" ? v.initial : 0}
                  onValue={(n = typeof v.initial === "number" ? v.initial : 0) => setCarry({ ...carry, variables: { ...carry.variables, [v.id]: clampVariable(v, n) } })} />
              ) : (
                <TextInput key={v.id} label={v.label} value={typeof carry.variables?.[v.id] === "string" ? String(carry.variables[v.id]) : typeof v.initial === "string" ? v.initial : ""}
                  onValue={(text) => setCarry({ ...carry, variables: { ...carry.variables, [v.id]: text } })} />
              )
            ))}
          </fieldset>
        )}
        {events.length > 0 && (
          <fieldset>
            <legend className="text-sm font-semibold">Événements déjà survenus</legend>
            {events.map((e) => (
              <Check key={e.id} label={e.label} checked={!!carry.events?.includes(e.id)}
                onChange={(on) => setCarry({ ...carry, events: on ? [...(carry.events ?? []), e.id] : (carry.events ?? []).filter((id) => id !== e.id) })} />
            ))}
          </fieldset>
        )}
        {facts.length > 0 && characters.length > 0 && (
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-sm font-semibold">Souvenirs</legend>
            {characters.map((c) => (
              <div key={c.id} className="rounded-xl bg-ink-950/50 p-3">
                <p className="mb-2 text-sm font-semibold text-cream-300">{c.name}</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {facts.map((f) => {
                    const current = carry.knowledge?.find((k) => k.characterId === c.id && k.factId === f.id);
                    return (
                      <SelectInput key={`${c.id}:${f.id}`} label={f.label} value={current?.source ?? ""}
                        options={[{ value: "", label: "Ne sait pas" }, ...Object.entries(knowledgeSourceLabels).map(([value, label]) => ({ value, label }))]}
                        onValue={(source) => setKnowledge(c.id, f.id, source)} />
                    );
                  })}
                </div>
              </div>
            ))}
          </fieldset>
        )}
        {locked.length > 0 && (
          <fieldset>
            <legend className="text-sm font-semibold">Scènes déjà débloquées</legend>
            {locked.map((s) => (
              <Check key={s.id} label={s.title} checked={!!carry.unlockedScenes?.includes(s.id)}
                onChange={(v) => setCarry({ ...carry, unlockedScenes: v ? [...(carry.unlockedScenes ?? []), s.id] : carry.unlockedScenes?.filter((x) => x !== s.id) })} />
            ))}
          </fieldset>
        )}
        {relationshipStats.length > 0 && characters.length > 0 && (
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-sm font-semibold">Relations</legend>
            {characters.map((c) => (
              <div key={c.id} className="rounded-xl bg-ink-950/50 p-3">
                <p className="mb-2 text-sm font-semibold text-cream-300">{c.name}</p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {relationshipStats.map((s) => (
                    <NumberInput key={s.id} label={s.label} min={s.min} max={s.max} fallback={s.initial} value={getAffinity(relations, c.id, s.id, relationshipStats)}
                      onValue={(v = s.initial) => setCarry({ ...carry, relationships: { ...carry.relationships, [c.id]: { ...relations[c.id], [s.id]: clampStat(s, v) } } })} />
                  ))}
                </div>
              </div>
            ))}
          </fieldset>
        )}
      </div>
    </Modal>
  );
}
