"use client";

import { ChapterList } from "@/components/stories/story-details";
import { ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Section } from "@/components/ui/section";
import { routes } from "@/config/site";
import type { Id } from "@/domain/common";
import type { ChapterSummary } from "@/domain/story";
import { EndingsList, type EndingSummary } from "./endings-list";
import { useProgress } from "./use-progress";

interface Scope {
  storyId: Id;
}

function useStoryProgress({ storyId }: Scope) {
  const { records } = useProgress();
  return records.find((r) => r.storyId === storyId)?.progress ?? null;
}

export function StartButton({ slug, ...scope }: Scope & { slug: string }) {
  const progress = useStoryProgress(scope);
  const ended = progress?.checkpoint?.status === "story_end";
  const label = ended ? "Revoir la fin" : progress ? "Continuer" : "Commencer";
  return (
    <ButtonLink href={routes.reader(slug)} className="sm:px-8">
      <Icon name="play" className="size-4" /> {label}
    </ButtonLink>
  );
}

export function PlayerChapterList({ slug, chapters, isPreview, ...scope }: Scope & { slug: string; chapters: ChapterSummary[]; isPreview: boolean }) {
  const progress = useStoryProgress(scope);
  return <ChapterList chapters={chapters} progress={progress} slug={slug} isPreview={isPreview} />;
}

export function PlayerEndings({ endings, ...scope }: Scope & { endings: EndingSummary[] }) {
  const reached = useStoryProgress(scope)?.endingsReached ?? [];
  return (
    <Section title="Fins" description={`${reached.length} sur ${endings.length} découvertes. Rejouez l'histoire pour trouver les autres.`} className="max-w-3xl">
      <EndingsList endings={endings} reached={reached} />
    </Section>
  );
}
