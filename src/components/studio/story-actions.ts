"use client";

import { useRouter } from "next/navigation";
import { invalidateCatalog } from "@/components/stories/use-catalog";
import { studioRoutes } from "@/config/site";
import { pluralize } from "@/lib/format";
import { duplicateStory, fromBundledStory, type StudioStory } from "@/studio/model";
import { takenSlugs, useImport, useStudio } from "./context";
import { useFeedback, useTask } from "./ui";

export function useStoryActions(onChanged?: () => unknown) {
  const { studio, bundled } = useStudio();
  const { confirm } = useFeedback();
  const { busy, run } = useTask();
  const router = useRouter();
  const importOne = useImport();

  const load = async (id: string, isBundled: boolean): Promise<StudioStory> => {
    if (isBundled) {
      const b = bundled.find((x) => x.story.id === id)!;
      return fromBundledStory(b.story, b.narrative);
    }
    const doc = await studio.getStory(id);
    if (!doc) throw new Error("story_not_found");
    return doc;
  };

  return {
    busy,
    duplicate: (id: string, isBundled = false) =>
      run(async () => {
        const [doc, listing] = await Promise.all([load(id, isBundled), studio.listStories()]);
        const copy = await studio.createStory(duplicateStory(doc, takenSlugs(listing, bundled)));
        router.push(studioRoutes.story(copy.id));
      }, "Copie créée en brouillon."),

    remove: async (story: { id: string; title: string; chapterCount: number }) => {
      const players = await studio.dashboard().then((d) => d.playersByStory[story.id] ?? 0, () => 0);
      const ok = await confirm({
        title: "Supprimer cette histoire ?",
        message: `« ${story.title} », ses personnages et ${pluralize(story.chapterCount, "chapitre")} seront définitivement supprimés.${players ? ` ${pluralize(players, "joueur")} l'ont commencée : leur progression est conservée mais ne sera plus accessible.` : ""}`,
        confirmLabel: "Supprimer définitivement",
        requireText: story.title,
      });
      if (!ok) return false;
      return run(async () => {
        await studio.deleteStory(story.id);
        invalidateCatalog();
        await onChanged?.();
      }, "Histoire supprimée.");
    },

    importStories: async (ids: string[], open?: string) => {
      const ok = await confirm({
        title: ids.length > 1 ? `Reprendre ${ids.length} histoires ?` : "Reprendre cette histoire ?",
        message: "Le contenu sera copié dans le Studio et restera publié. Les identifiants sont conservés, donc les joueurs gardent leur progression.",
        confirmLabel: "Reprendre",
        danger: false,
      });
      if (!ok) return;
      await run(async () => {
        try {
          for (const id of ids) await importOne(id);
        } finally {
          invalidateCatalog();
          await onChanged?.();
        }
        if (open) router.push(open);
      }, ids.length > 1 ? "Histoires reprises dans le Studio." : "Histoire reprise dans le Studio.");
    },
  };
}
