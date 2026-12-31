"use client";

import { AnimatePresence, motion } from "motion/react";
import { LayeredCharacter } from "@/components/character/layered-character";
import { AssetImage } from "@/components/ui/asset-image";
import { StoredImage } from "@/components/ui/stored-image";
import type { AssetKey, Id } from "@/domain/common";
import { isSpeaking } from "@/engine/dialogue";
import type { Ambiance, Stage, StagePosition } from "@/engine/narrative/types";
import { resolveCastVisual, type CastMember } from "@/engine/wardrobe/cast";
import { cn } from "@/lib/cn";

export type { CastMember };

export const ambianceStyles: Record<Ambiance, string> = {
  warm: "bg-gradient-to-t from-ember-500/35 via-gold-400/10 to-ember-400/20",
  night: "bg-gradient-to-b from-indigo-950/70 via-indigo-900/40 to-ink-950/60",
  tense: "bg-[radial-gradient(circle,transparent_35%,rgb(120_10_20/0.6))]",
  dreamy: "bg-gradient-to-tr from-fuchsia-500/30 via-violet-400/15 to-lagoon-300/30",
  melancholy: "bg-slate-600/35 backdrop-saturate-50",
};

const positions: Record<StagePosition, string> = {
  left: "left-[27%] md:left-[32%]",
  center: "left-1/2",
  right: "left-[73%] md:left-[68%]",
};

export function StageBackground({ asset, ambiance }: { asset: AssetKey; ambiance?: Ambiance }) {
  return (
    <div className="absolute inset-0 overflow-hidden bg-ink-900" data-slot="background">
      <AnimatePresence initial={false}>
        <motion.div key={asset} className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.8 }}>
          {asset && <AssetImage asset={asset} eager />}
        </motion.div>
      </AnimatePresence>
      {ambiance && <div data-ambiance={ambiance} className={cn("absolute inset-0", ambianceStyles[ambiance])} />}
      <div className="absolute inset-0 bg-gradient-to-b from-ink-950/70 via-transparent to-ink-950" />
    </div>
  );
}

export function StageCharacters({ stage, cast, speakerId }: { stage: Stage; cast: CastMember[]; speakerId: Id | null }) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" data-slot="characters">
      <AnimatePresence initial={false}>
        {stage.characters.map((staged) => {
          const { characterId, position } = staged;
          const member = cast.find((c) => c.id === characterId);
          if (!member) return null;
          const active = isSpeaking(stage, characterId, speakerId);
          const visual = resolveCastVisual(member, staged);
          const motionClass = staged.animation && staged.animation !== "none" ? `stage-${staged.animation}` : "stage-breathe";
          if (visual?.kind === "image") {
            return (
              <motion.div
                key={characterId}
                className={cn("absolute top-[14%] bottom-0 w-[70%] -translate-x-1/2 md:w-[45%]", positions[position], motionClass, active ? "z-10" : "z-0")}
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0, scale: active ? 1 : 0.94, filter: active ? "brightness(1)" : "brightness(0.55)" }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.45 }}
              >
                <StoredImage asset={visual.asset} alt={member.name} fill sizes="60vw" loading="eager" draggable={false} className="object-contain object-bottom drop-shadow-2xl select-none" />
              </motion.div>
            );
          }
          return (
            <motion.div
              key={characterId}
              className={cn("absolute top-[16%] h-[105%] -translate-x-1/2 md:top-[12%] md:h-[125%]", positions[position], motionClass, active ? "z-10" : "z-0")}
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0, scale: active ? 1 : 0.94, filter: active ? "brightness(1)" : "brightness(0.55)" }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.45 }}
            >
              <LayeredCharacter layers={member.layers} label={member.name} className="h-full drop-shadow-2xl" />
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
