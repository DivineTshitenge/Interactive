import type { Metadata } from "next";
import { SaveStatusNotice } from "@/components/progress/save-sync";
import { LiveStartedStories, LiveSyncPanel } from "@/components/stories/live-catalog";
import { StoryGrid } from "@/components/stories/story-card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader, Section } from "@/components/ui/section";
import { repositories } from "@/data";

export const metadata: Metadata = { title: "Ma bibliothèque" };

export default async function LibraryPage() {
  const [stories, categories, saved] = await Promise.all([
    repositories.stories.listStories(),
    repositories.stories.listCategories(),
    repositories.player.listSavedStories(),
  ]);
  const savedStories = stories.filter((s) => saved.some((entry) => entry.storyId === s.id));

  return (
    <div className="container-page">
      <PageHeader eyebrow="Votre collection" title="Ma bibliothèque" description="Retrouvez vos lectures en cours et les histoires que vous gardez de côté." />
      <SaveStatusNotice />
      <LiveSyncPanel stories={stories} />

      <Section title="Continuer la lecture" description="Histoires commencées et progression par chapitre." className="mt-10 md:mt-12">
        <LiveStartedStories stories={stories} />
      </Section>

      <Section title="Histoires sauvegardées">
        {savedStories.length > 0 ? (
          <StoryGrid stories={savedStories} categories={categories} />
        ) : (
          <EmptyState icon="bookmark" title="Rien de sauvegardé pour l'instant" description="Vous pourrez ajouter une histoire à cette liste depuis sa page de présentation." />
        )}
      </Section>
    </div>
  );
}
