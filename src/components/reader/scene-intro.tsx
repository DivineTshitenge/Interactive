"use client";

import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { AssetImage } from "@/components/ui/asset-image";
import type { Scene, TimeOfDay } from "@/engine/narrative/types";
import { assetUrl } from "@/services/storage/assets";

const timeLabels: Record<TimeOfDay, string> = { dawn: "Aube", day: "Jour", dusk: "Crépuscule", night: "Nuit" };

const camera: Record<string, { scale: number; x: string; y: string }> = {
  none: { scale: 1, x: "0%", y: "0%" },
  "zoom-in": { scale: 1.12, x: "0%", y: "0%" },
  "zoom-out": { scale: 1, x: "0%", y: "0%" },
  "pan-left": { scale: 1.08, x: "-4%", y: "0%" },
  "pan-right": { scale: 1.08, x: "4%", y: "0%" },
  "pan-up": { scale: 1.08, x: "0%", y: "-4%" },
  "pan-down": { scale: 1.08, x: "0%", y: "4%" },
  parallax: { scale: 1.1, x: "3%", y: "-2%" },
};

/** Introduction du lieu, avant les dialogues. Un clic la passe. */
export function SceneIntro({ scene, onDone }: { scene: Scene; onDone: () => void }) {
  const intro = scene.intro;
  const duration = intro?.durationMs ?? 2800;
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setVisible(false);
      onDone();
    }, duration);
    return () => window.clearTimeout(timer);
  }, [duration, onDone, scene.id]);

  if (!intro || !visible) return null;
  const move = camera[intro.camera ?? "zoom-in"];
  const startScale = intro.camera === "zoom-out" ? 1.14 : 1;

  return (
    <button type="button" onClick={onDone} className="absolute inset-0 z-30 overflow-hidden bg-ink-950 text-left" aria-label="Passer l'introduction">
      {intro.kind === "video" ? (
        <video className="absolute inset-0 h-full w-full object-cover" src={assetUrl(intro.asset)} autoPlay muted playsInline />
      ) : (
        <motion.div className="absolute inset-0" initial={{ scale: startScale, x: 0, y: 0 }} animate={{ scale: move.scale, x: move.x, y: move.y }} transition={{ duration: duration / 1000, ease: "easeInOut" }}>
          <AssetImage asset={intro.asset} eager />
        </motion.div>
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-transparent to-ink-950/40" />
      <div className="absolute inset-x-0 bottom-16 px-6 text-center">
        {intro.showPlace && scene.location && <p className="font-display text-3xl">{scene.location}</p>}
        {intro.showTime && scene.timeOfDay && <p className="mt-2 text-sm tracking-[0.2em] text-ember-300 uppercase">{timeLabels[scene.timeOfDay]}</p>}
      </div>
    </button>
  );
}
