"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { AssetImage } from "@/components/ui/asset-image";
import { ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { routes } from "@/config/site";
import type { StorySummary } from "@/domain/story";
import { cn } from "@/lib/cn";
import { formatLocation } from "@/lib/format";

export type FeaturedStory = StorySummary & { genres: string[] };

export function FeaturedCarousel({ stories }: { stories: FeaturedStory[] }) {
  const [index, setIndex] = useState(0);
  const story = stories[index] ?? stories[0];
  if (!story) return null;

  const go = (step: number) => setIndex((i) => (i + step + stories.length) % stories.length);

  return (
    <div className="relative isolate overflow-hidden rounded-3xl bg-ink-900 ring-1 ring-white/10" aria-roledescription="carrousel" aria-label="Histoires à la une">
      <div className="relative aspect-[4/5] sm:aspect-[16/10] lg:aspect-[21/9]">
        <AnimatePresence initial={false}>
          <motion.div
            key={story.id}
            className="absolute inset-0 touch-pan-y"
            initial={{ opacity: 0, scale: 1.06 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.15}
            onDragEnd={(_, info) => {
              if (Math.abs(info.offset.x) > 50) go(info.offset.x < 0 ? 1 : -1);
            }}
          >
            <AssetImage asset={story.coverAsset} className="sm:hidden" />
            <AssetImage asset={story.bannerAsset} className="hidden sm:block" />
          </motion.div>
        </AnimatePresence>
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/50 to-transparent sm:bg-gradient-to-r sm:from-ink-950 sm:via-ink-950/60 sm:via-35% sm:to-65%" />

        <div className="pointer-events-none absolute inset-0 flex flex-col justify-end p-5 sm:justify-center sm:p-10 lg:p-14">
          <AnimatePresence initial={false}>
            <motion.div key={story.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.1 }} className="max-w-md" aria-live="polite">
              <p className="text-xs font-bold tracking-[0.18em] text-ember-300 uppercase">
                {story.genres.join(" · ")} — {formatLocation(story.location)}
              </p>
              <h3 className="mt-3 font-display text-3xl leading-[1.05] font-medium text-balance md:text-5xl">{story.title}</h3>
              <p className="mt-3 leading-relaxed text-cream-100/90 md:text-lg">{story.tagline}</p>
              <ButtonLink href={routes.story(story.slug)} className="pointer-events-auto mt-6">
                Découvrir l&apos;histoire <Icon name="arrowRight" className="size-4" />
              </ButtonLink>
            </motion.div>
          </AnimatePresence>

          <div className="pointer-events-auto mt-6 flex items-center gap-3 sm:mt-10">
            <button type="button" onClick={() => go(-1)} aria-label="Histoire précédente" className="glass grid size-10 place-items-center rounded-full hover:bg-white/10">
              <Icon name="arrowLeft" className="size-4" />
            </button>
            <div className="flex">
              {stories.map((s, i) => (
                <button key={s.id} type="button" onClick={() => setIndex(i)} aria-label={`Afficher ${s.title}`} aria-current={i === index} className="grid h-10 place-items-center px-1">
                  <span className={cn("h-1.5 rounded-full transition-all duration-300", i === index ? "w-7 bg-ember-400" : "w-1.5 bg-white/40")} />
                </button>
              ))}
            </div>
            <button type="button" onClick={() => go(1)} aria-label="Histoire suivante" className="glass grid size-10 place-items-center rounded-full hover:bg-white/10">
              <Icon name="arrowRight" className="size-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
