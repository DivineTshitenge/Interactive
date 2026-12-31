"use client";

import { useRouter } from "next/navigation";
import { invalidateCatalog } from "@/components/stories/use-catalog";
import { ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { editorialStatusLabels, storyStatusLabels } from "@/config/labels";
import { routes, studioRoutes } from "@/config/site";
import { StudioError } from "@/data/supabase/studio-repository";
import { cn } from "@/lib/cn";
import { formatDate, pluralize } from "@/lib/format";
import type { Autosave } from "@/studio/autosave";
import type { EditorialStatus } from "@/studio/model";
import { checkPublication, type Issue } from "@/studio/validation";
import { useStudio } from "../context";
import { useStoryActions } from "../story-actions";
import { Btn, Panel, StatusBadge, useFeedback, useTask } from "../ui";
import { useEditor, type EditorLocation } from "./editor-context";

const steps: { status: EditorialStatus; text: string }[] = [
  { status: "draft", text: "Visible uniquement par les administrateurs." },
  { status: "in_review", text: "En relecture par l'équipe, toujours invisible pour les joueurs." },
  { status: "published", text: "Visible par tous les joueurs dans le catalogue." },
];

export function issueLocation(issue: Issue): EditorLocation {
  if (issue.chapterId) return { tab: issue.sceneId ? "scenario" : "chapitres", chapterId: issue.chapterId, sceneId: issue.sceneId, nodeId: issue.nodeId };
  if (/fin|statistique|variable|événement|fait|drapeau/i.test(issue.message)) return { tab: "regles" };
  if (/chapitre/i.test(issue.message)) return { tab: "chapitres" };
  return { tab: "infos" };
}

export function IssueList({ issues, onOpen }: { issues: Issue[]; onOpen: (issue: Issue) => void }) {
  const sorted = [...issues].sort((a, b) => (a.level === b.level ? 0 : a.level === "error" ? -1 : 1));
  return (
    <ul className="flex max-h-[32rem] flex-col gap-1 overflow-y-auto">
      {sorted.map((issue, i) => (
        <li key={i}>
          <button type="button" onClick={() => onOpen(issue)} className="flex min-h-10 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm hover:bg-white/5">
            <Icon name={issue.level === "error" ? "warning" : "info"} className={cn("size-4 shrink-0", issue.level === "error" ? "text-red-300" : "text-gold-300")} />
            <span className="sr-only">{issue.level === "error" ? "Erreur :" : "Avertissement :"}</span>
            <span className="min-w-0 flex-1">{issue.message}</span>
            <Icon name="chevronRight" className="size-4 shrink-0 text-cream-400" />
          </button>
        </li>
      ))}
    </ul>
  );
}

interface Props {
  issues: Issue[];
  auto: Autosave;
  ensureSaved: () => Promise<boolean>;
  unpublished: boolean;
}

export function PublicationTab({ issues, auto, ensureSaved, unpublished }: Props) {
  const { doc, go, preview } = useEditor();
  const { studio } = useStudio();
  const { confirm } = useFeedback();
  const { busy, run } = useTask();
  const router = useRouter();
  const actions = useStoryActions();
  const errors = issues.filter((i) => i.level === "error").length;
  const warnings = issues.length - errors;
  const published = doc.editorialStatus === "published";

  async function change(status: EditorialStatus) {
    if (!(await ensureSaved())) return;
    const current = auto.getState().doc;
    if (status === "published") {
      if (checkPublication(current).some((i) => i.level === "error")) return;
      const ok = await confirm({
        title: published ? "Publier les modifications ?" : "Publier cette histoire ?",
        message: published
          ? "Les joueurs verront cette nouvelle version. Si un joueur se trouvait sur un bloc supprimé, sa partie reprendra au début de l'histoire."
          : `« ${current.title} » apparaîtra dans le catalogue de tous les joueurs. Son adresse ne pourra plus être modifiée.`,
        confirmLabel: "Publier",
        danger: false,
      });
      if (!ok) return;
    } else if (published) {
      const players = await studio.dashboard().then((d) => d.playersByStory[current.id] ?? 0, () => 0);
      const ok = await confirm({
        title: "Retirer cette histoire du catalogue ?",
        message: `« ${current.title} » passera au statut « ${editorialStatusLabels[status]} » et ne sera plus visible des joueurs.${players ? ` La progression de ${pluralize(players, "joueur")} est conservée et redeviendra accessible à la republication.` : ""}`,
        confirmLabel: "Dépublier",
      });
      if (!ok) return;
    }
    await run(async () => {
      const next = await studio.setStatus(current.id, status, auto.getState().doc.revision);
      if (!next) throw new StudioError("conflict", "Cette histoire a été modifiée ailleurs. Rechargez la page.");
      auto.reset(next);
      invalidateCatalog();
    }, status === "published" ? "Histoire publiée." : `Statut : ${editorialStatusLabels[status]}.`);
  }

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[1fr_24rem]">
      <div className="flex min-w-0 flex-col gap-5">
        <Panel title="Statut éditorial" action={<StatusBadge status={doc.editorialStatus} />}>
          <ol className="grid gap-3 md:grid-cols-3">
            {steps.map((s, i) => (
              <li key={s.status} aria-current={s.status === doc.editorialStatus ? "step" : undefined}
                className={cn("rounded-xl border p-3", s.status === doc.editorialStatus ? "border-ember-400/60 bg-ember-400/10" : "border-white/[0.07]")}>
                <p className="text-sm font-semibold">{i + 1}. {editorialStatusLabels[s.status]}</p>
                <p className="mt-1 text-xs leading-relaxed text-cream-400">{s.text}</p>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-sm text-cream-300">
            {published
              ? `Publiée${doc.publishedAt ? ` depuis le ${formatDate(doc.publishedAt)}` : ""}. ${unpublished ? "Vos dernières modifications ne sont pas encore visibles des joueurs." : "Les joueurs voient la dernière version."}`
              : `État affiché aux joueurs après publication : ${storyStatusLabels[doc.releaseStatus]}.`}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {(!published || unpublished) && (
              <Btn variant="primary" icon="upload" disabled={busy || errors > 0} onClick={() => void change("published")}>{published ? "Publier les modifications" : "Publier"}</Btn>
            )}
            {doc.editorialStatus !== "in_review" && <Btn disabled={busy} onClick={() => void change("in_review")}>{published ? "Dépublier et mettre en révision" : "Mettre en révision"}</Btn>}
            {doc.editorialStatus !== "draft" && <Btn disabled={busy} variant={published ? "danger" : "secondary"} onClick={() => void change("draft")}>{published ? "Dépublier" : "Repasser en brouillon"}</Btn>}
            {published && <ButtonLink size="sm" variant="ghost" href={routes.story(doc.slug)} target="_blank">Voir sur le site <Icon name="arrowRight" className="size-4" /></ButtonLink>}
          </div>
        </Panel>

        <Panel title="Vérifications" description={errors ? `${pluralize(errors, "erreur")} à corriger avant de publier.` : warnings ? `Prête à publier, avec ${pluralize(warnings, "avertissement")}.` : undefined}>
          {issues.length ? <IssueList issues={issues} onOpen={(i) => go(issueLocation(i))} /> : (
            <p className="flex items-center gap-2 text-sm text-malachite-300"><Icon name="check" className="size-4" /> Tout est en ordre.</p>
          )}
        </Panel>
      </div>

      <div className="flex min-w-0 flex-col gap-5">
        <Panel title="Prévisualisation" description="Testez la version de travail avec le lecteur du jeu. Aucune progression n'est enregistrée.">
          <div className="flex flex-col items-stretch gap-2">
            <Btn icon="play" onClick={() => preview()}>Tester l&apos;histoire</Btn>
            {doc.chapters.map((c, i) => c.script && (
              <Btn key={c.id} variant="ghost" className="justify-start!" onClick={() => preview(c.id)}><span className="truncate">{i + 1}. {c.title}</span></Btn>
            ))}
          </div>
        </Panel>
        <Panel title="Autres actions">
          <div className="flex flex-wrap gap-2">
            <Btn icon="copy" disabled={actions.busy} onClick={async () => { if (await ensureSaved()) await actions.duplicate(doc.id); }}>Dupliquer</Btn>
            <Btn icon="trash" variant="danger" disabled={actions.busy} onClick={async () => {
              if (await actions.remove({ id: doc.id, title: doc.title, chapterCount: doc.chapters.length })) {
                auto.reset(auto.getState().doc);
                router.replace(studioRoutes.stories);
              }
            }}>Supprimer</Btn>
          </div>
        </Panel>
      </div>
    </div>
  );
}
