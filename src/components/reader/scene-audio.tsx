"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import type { Scene } from "@/engine/narrative/types";
import { sceneAmbience, sceneMusic, type ResolvedAudio } from "@/engine/narrative/presentation";
import { assetUrl } from "@/services/storage/assets";

function fade(audio: HTMLAudioElement, to: number, ms: number) {
  if (ms <= 0) {
    audio.volume = to;
    return;
  }
  const from = audio.volume;
  const start = performance.now();
  const tick = (now: number) => {
    const t = Math.min(1, (now - start) / ms);
    audio.volume = from + (to - from) * t;
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function playCue(current: HTMLAudioElement | null, cue: ResolvedAudio, enabled: boolean): HTMLAudioElement | null {
  if (!enabled || !cue.asset) {
    if (current) {
      fade(current, 0, cue.fadeOutMs);
      const stopping = current;
      window.setTimeout(() => stopping.pause(), cue.fadeOutMs);
    }
    return null;
  }
  if (current && current.dataset.asset === cue.asset && cue.mode === "continue") {
    current.volume = cue.volume;
    return current;
  }
  if (current) {
    fade(current, 0, cue.fadeOutMs);
    const previous = current;
    window.setTimeout(() => previous.pause(), cue.fadeOutMs);
  }
  const next = new Audio(assetUrl(cue.asset));
  next.loop = true;
  next.dataset.asset = cue.asset;
  next.volume = cue.fadeInMs ? 0 : cue.volume;
  if (cue.startMs) next.currentTime = cue.startMs / 1000;
  void next.play().catch(() => undefined);
  fade(next, cue.volume, cue.fadeInMs);
  if (cue.stopMs) window.setTimeout(() => next.pause(), cue.stopMs);
  return next;
}

/** Une piste de musique et une piste d'ambiance. Les effets sont joués une fois. */
export function SceneSoundtrack({ scene, nodeId }: { scene: Scene; nodeId: string | null }) {
  const [on, setOn] = useState(false);
  const music = useRef<HTMLAudioElement | null>(null);
  const ambience = useRef<HTMLAudioElement | null>(null);
  const lastMusic = useRef<ResolvedAudio | null>(null);
  const lastAmbience = useRef<ResolvedAudio | null>(null);
  const played = useRef(new Set<string>());

  useEffect(() => {
    const nextMusic = sceneMusic(scene, lastMusic.current);
    const nextAmbience = sceneAmbience(scene, lastAmbience.current);
    lastMusic.current = nextMusic;
    lastAmbience.current = nextAmbience;
    music.current = playCue(music.current, nextMusic, on);
    ambience.current = playCue(ambience.current, nextAmbience, on);
    return () => {
      music.current?.pause();
      ambience.current?.pause();
    };
  }, [scene, on]);

  useEffect(() => {
    if (!on) return;
    for (const cue of scene.soundtrack?.sfx ?? []) {
      const due = cue.at === "scene" || cue.nodeId === nodeId;
      const key = `${scene.id}:${cue.id}:${nodeId ?? ""}`;
      if (!due || played.current.has(key)) continue;
      played.current.add(key);
      window.setTimeout(() => {
        const audio = new Audio(assetUrl(cue.asset));
        audio.volume = cue.volume ?? 0.8;
        void audio.play().catch(() => undefined);
      }, cue.delayMs ?? 0);
    }
  }, [scene, nodeId, on]);

  const hasSound = !!(scene.audio || scene.soundtrack?.music?.asset || scene.soundtrack?.ambience?.asset || scene.soundtrack?.sfx?.length);
  if (!hasSound && !on) return null;
  return (
    <button type="button" onClick={() => setOn((v) => !v)} aria-pressed={on} aria-label="Ambiance sonore" className="glass grid size-11 shrink-0 place-items-center rounded-full">
      <Icon name={on ? "music" : "mute"} />
    </button>
  );
}
