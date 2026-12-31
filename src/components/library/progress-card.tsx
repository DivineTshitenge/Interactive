import Link from "next/link";
import { AssetImage } from "@/components/ui/asset-image";
import { ProgressBar } from "@/components/ui/progress-bar";
import { routes } from "@/config/site";
import type { StorySummary } from "@/domain/story";
import { getCompletionRatio, type StoryProgress } from "@/engine/progression";
import { formatDateTime, pluralize } from "@/lib/format";

export function ProgressCard({ story, progress }: { story: StorySummary; progress: StoryProgress }) {
  const ratio = getCompletionRatio(progress, story.chapterCount);
  return (
    <Link href={routes.story(story.slug)} className="flex gap-4 rounded-2xl border border-white/5 bg-ink-900 p-3 hover:bg-ink-800">
      <div className="relative aspect-[3/4] w-20 shrink-0 overflow-hidden rounded-xl">
        <AssetImage asset={story.coverAsset} sizes="80px" />
      </div>
      <div className="flex flex-1 flex-col justify-center gap-3 pr-2">
        <h3 className="font-display text-lg">{story.title}</h3>
        <ProgressBar value={ratio} label={`Progression dans ${story.title}`} />
        <p className="text-xs text-cream-400">
          {progress.completedChapterIds.length} / {story.chapterCount} chapitres · {Math.round(ratio * 100)} %
          {progress.endingsReached.length > 0 && ` · ${pluralize(progress.endingsReached.length, "fin découverte", "fins découvertes")}`}
        </p>
        <p className="-mt-1.5 text-xs text-cream-400">Dernière lecture : {formatDateTime(progress.updatedAt)}</p>
      </div>
    </Link>
  );
}
