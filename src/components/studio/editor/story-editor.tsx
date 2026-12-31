"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FormMessage } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { studioRoutes } from "@/config/site";
import { describeStudioError } from "@/data/supabase/studio-repository";
import { cn } from "@/lib/cn";
import { createAutosave, type AutosaveStatus } from "@/studio/autosave";
import { checkDraft, type StudioStory } from "@/studio/model";
import { checkPublication } from "@/studio/validation";
import { takenSlugs, useStudio } from "../context";
import { useStoryActions } from "../story-actions";
import { Btn, Loaded, StatusBadge, Tabs, useFeedback, useResource } from "../ui";
import { useEditor } from "./editor-context";
import { ChaptersTab } from "./chapters-tab";
import { CharactersTab } from "./characters-tab";
import { EditorContext, type EditorLocation, type EditorTab } from "./editor-context";
import { InfoTab } from "./info-tab";
import { PublicationTab } from "./publication-tab";
import { RulesTab } from "./rules-tab";
import { ScriptTab } from "./script-tab";

const TABS: EditorTab[] = ["infos", "personnages", "apparence", "chapitres", "scenario", "dialogues", "sons", "transitions", "apercu", "regles", "publication"];

const statusText: Record<AutosaveStatus, string> = {
  saved: "Enregistré",
  pending: "Modifications…",
  saving: "Enregistrement…",
  invalid: "À corriger",
  error: "Échec de l'enregistrement",
  conflict: "Conflit",
};

export function StoryEditor() {
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const { studio, bundled } = useStudio();
  const resource = useResource(useCallback(async () => {
    const [doc, listing] = await Promise.all([studio.getStory(id), studio.listStories()]);
    return { id, doc, reserved: takenSlugs(listing, bundled, id) };
  }, [studio, bundled, id]));

  if (resource.data && resource.data.id !== id) return <Loaded resource={{ ...resource, data: undefined }}>{() => null}</Loaded>;
  return (
    <Loaded resource={resource}>
      {({ doc, reserved }) => (doc ? <Editor key={doc.id} initial={doc} reserved={reserved} /> : <MissingStory id={id} onImported={resource.reload} />)}
    </Loaded>
  );
}

function PreviewStep() {
  const { doc, preview, location } = useEditor();
  const chapter = doc.chapters.find((c) => c.id === location.chapterId) ?? doc.chapters.find((c) => c.script);
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-white/[0.07] bg-ink-900 p-5">
      <h2 className="font-display text-2xl">Prévisualiser et tester</h2>
      <p className="text-sm text-cream-300">L&apos;aperçu utilise le moteur du jeu. Il ne modifie aucune sauvegarde de joueur. Revenez à l&apos;éditeur sans perdre vos modifications.</p>
      <div className="flex flex-wrap gap-2">
        <Btn variant="primary" icon="play" onClick={() => void preview()}>Depuis le début</Btn>
        {chapter?.script && <Btn icon="eye" onClick={() => void preview(chapter.id)}>Depuis ce chapitre</Btn>}
        {chapter?.script && location.sceneId && <Btn icon="eye" onClick={() => void preview(chapter.id, location.sceneId)}>Depuis cette scène</Btn>}
      </div>
    </div>
  );
}

function MissingStory({ id, onImported }: { id: string; onImported: () => Promise<void> }) {
  const { bundled } = useStudio();
  const actions = useStoryActions(onImported);
  const entry = bundled.find((b) => b.story.id === id);
  return entry ? (
    <EmptyState icon="download" title={entry.story.title} description="Cette histoire est embarquée dans l'application. Reprenez-la dans le Studio pour la modifier."
      action={<Btn variant="primary" disabled={actions.busy} onClick={() => void actions.importStories([id])}>Reprendre dans le Studio</Btn>} />
  ) : (
    <EmptyState icon="stories" title="Histoire introuvable" description="Cette histoire n'existe pas ou a été supprimée." action={<ButtonLink href={studioRoutes.stories} size="sm">Retour aux histoires</ButtonLink>} />
  );
}

function Editor({ initial, reserved }: { initial: StudioStory; reserved: string[] }) {
  const { studio } = useStudio();
  const { confirm, toast } = useFeedback();
  const router = useRouter();
  const params = useSearchParams();
  const [auto] = useState(() => createAutosave({ initial, save: studio.saveStory, validate: (d) => checkDraft(d, reserved), describeError: describeStudioError }));
  const { doc, status, problems } = useSyncExternalStore(auto.subscribe, auto.getState, auto.getState);
  const [location, setLocation] = useState<EditorLocation>(() => {
    const tab = params.get("onglet") as EditorTab;
    return { tab: TABS.includes(tab) ? tab : "infos", chapterId: params.get("chapitre") ?? undefined, sceneId: params.get("scene") ?? undefined, nodeId: params.get("bloc") ?? undefined, characterId: params.get("perso") ?? undefined };
  });

  useEffect(() => {
    auto.activate();
    const warn = (e: BeforeUnloadEvent) => {
      if (auto.isDirty()) {
        void auto.flush();
        e.preventDefault();
      }
    };
    const save = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        void auto.flush();
      }
    };
    window.addEventListener("beforeunload", warn);
    window.addEventListener("keydown", save);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("keydown", save);
      auto.dispose();
    };
  }, [auto]);

  const go = useCallback((next: EditorLocation) => {
    setLocation(next);
    window.history.replaceState(null, "", studioRoutes.story(initial.id, { onglet: next.tab, chapitre: next.chapterId }));
  }, [initial.id]);

  const ensureSaved = useCallback(async () => {
    const ok = await auto.flush();
    if (!ok) toast("Enregistrez d'abord vos modifications.", "error");
    return ok;
  }, [auto, toast]);

  const preview = useCallback(async (chapterId?: string, sceneId?: string, nodeId?: string) => {
    if (await ensureSaved()) router.push(studioRoutes.preview(initial.id, chapterId, sceneId, nodeId));
  }, [ensureSaved, router, initial.id]);

  const ctx = useMemo(() => ({ doc, update: auto.update, location, go, preview }), [doc, auto, location, go, preview]);
  const issues = useMemo(() => checkPublication(doc), [doc]);
  const errors = issues.filter((i) => i.level === "error").length;
  const unpublished = doc.editorialStatus === "published" && (doc.publishedRevision !== doc.revision || status !== "saved");

  async function reloadRemote() {
    if (!(await confirm({ title: "Abandonner vos modifications ?", message: "La version enregistrée sur le serveur remplacera la vôtre.", confirmLabel: "Charger la version du serveur" }))) return;
    const fresh = await studio.getStory(doc.id).catch(() => null);
    if (fresh) auto.reset(fresh);
    else toast("Impossible de charger la version du serveur.", "error");
  }
  async function overwrite() {
    if (!(await confirm({ title: "Écraser l'autre version ?", message: "Les modifications faites ailleurs seront remplacées par les vôtres.", confirmLabel: "Écraser" }))) return;
    const fresh = await studio.getStory(doc.id).catch(() => null);
    if (fresh) await auto.overwrite(fresh.revision);
    else toast("Cette histoire n'est plus disponible sur le serveur.", "error");
  }

  return (
    <EditorContext value={ctx}>
      <Link href={studioRoutes.stories} className="mb-3 inline-flex items-center gap-1.5 text-sm text-cream-400 hover:text-cream-50"><Icon name="arrowLeft" className="size-4" /> Histoires</Link>
      <header className="mb-4 flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h1 className="truncate font-display text-3xl tracking-tight">{doc.title || "Sans titre"}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
            <StatusBadge status={doc.editorialStatus} />
            <span role="status" className={cn("flex items-center gap-1", status === "saved" ? "text-cream-400" : status === "pending" || status === "saving" ? "text-cream-300" : "text-ember-300")}>
              <Icon name={status === "saved" ? "check" : status === "pending" || status === "saving" ? "refresh" : "warning"} className="size-3.5" />
              {statusText[status]}
            </span>
            {unpublished && <span className="text-gold-300">Modifications non publiées</span>}
          </div>
        </div>
        <Btn icon="eye" onClick={() => void preview()}>Prévisualiser</Btn>
        <Btn variant="primary" icon="upload" onClick={() => go({ tab: "publication" })}>{doc.editorialStatus === "published" ? "Gérer la publication" : "Publier…"}</Btn>
      </header>

      {(status === "invalid" || status === "error") && (
        <div className="mb-4 flex flex-col gap-2">
          <FormMessage>{problems.join(" ")} {status === "invalid" ? "L'enregistrement reprendra après correction." : "Nouvelle tentative automatique dans quelques secondes."}</FormMessage>
          {status === "error" && <Btn className="self-start" onClick={() => void auto.flush()}>Réessayer maintenant</Btn>}
        </div>
      )}
      {status === "conflict" && (
        <div className="mb-4 flex flex-col gap-2">
          <FormMessage>Cette histoire a été modifiée dans un autre onglet ou par un autre administrateur.</FormMessage>
          <div className="flex flex-wrap gap-2">
            <Btn onClick={() => void reloadRemote()}>Charger l&apos;autre version</Btn>
            <Btn variant="danger" onClick={() => void overwrite()}>Garder ma version</Btn>
          </div>
        </div>
      )}

      <Tabs<EditorTab> label="Sections de l'histoire" value={location.tab} onChange={(tab) => go({ tab, chapterId: location.chapterId, sceneId: location.sceneId })}
        tabs={[
          { value: "infos", label: "1. Informations", icon: "info" },
          { value: "personnages", label: "2. Personnages", icon: "users" },
          { value: "apparence", label: "3. Apparence", icon: "hanger" },
          { value: "chapitres", label: "4. Chapitres", icon: "journal" },
          { value: "scenario", label: "5. Scènes", icon: "branch" },
          { value: "dialogues", label: "6. Dialogues", icon: "pen" },
          { value: "sons", label: "7. Sons", icon: "music" },
          { value: "transitions", label: "8. Transitions", icon: "sparkle" },
          { value: "apercu", label: "9. Aperçu", icon: "eye" },
          { value: "regles", label: "Règles", icon: "sliders" },
          { value: "publication", label: "10. Publication", icon: "flag", badge: errors },
        ]} />
      <motion.div key={location.tab} role="tabpanel" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className="pt-5">
        {location.tab === "infos" && <InfoTab />}
        {(location.tab === "personnages" || location.tab === "apparence") && <CharactersTab />}
        {location.tab === "chapitres" && <ChaptersTab />}
        {(location.tab === "scenario" || location.tab === "dialogues" || location.tab === "sons" || location.tab === "transitions") && <ScriptTab focus={location.tab} />}
        {location.tab === "apercu" && <PreviewStep />}
        {location.tab === "regles" && <RulesTab />}
        {location.tab === "publication" && <PublicationTab issues={issues} auto={auto} ensureSaved={ensureSaved} unpublished={unpublished} />}
      </motion.div>
    </EditorContext>
  );
}
