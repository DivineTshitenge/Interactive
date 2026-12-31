"use client";

import type { Scene, SceneOutfit, StageCharacter } from "@/engine/narrative/types";
import { useEditor, withOptional } from "./editor-context";
import { useScope } from "./logic";
import { useStudio } from "../context";
import { AssetField } from "../media";
import { Btn, Check, NumberInput, SelectInput, TextInput } from "../ui";

const times = [
  { value: "", label: "Non précisé" },
  { value: "dawn", label: "Aube" },
  { value: "day", label: "Jour" },
  { value: "dusk", label: "Crépuscule" },
  { value: "night", label: "Nuit" },
];

export function SceneDirection({ focus, set }: { focus: "sons" | "transitions" | "tenues" | "all"; set: (scene: Scene) => void }) {
  const { scene } = useScope();
  const { doc } = useEditor();
  const { wardrobe } = useStudio();
  const looks = (wardrobe.looks ?? []).filter((look) => !look.archived);
  const opt = (patch: Partial<Scene>) => set(withOptional(scene, patch));
  const music = scene.soundtrack?.music ?? {};
  const ambience = scene.soundtrack?.ambience ?? {};

  const setTrack = (key: "music" | "ambience", patch: Record<string, unknown>) => {
    const soundtrack = { ...scene.soundtrack, [key]: { ...(scene.soundtrack?.[key] ?? {}), ...patch } };
    opt({ soundtrack });
  };

  return (
    <div className="flex flex-col gap-4">
      {(focus === "all" || focus === "transitions") && (
        <div className="grid gap-3 md:grid-cols-2">
          <SelectInput label="Moment de la journée" value={scene.timeOfDay ?? ""} options={times} onValue={(v) => opt({ timeOfDay: (v || undefined) as Scene["timeOfDay"] })} />
          <SelectInput label="Introduction" value={scene.intro?.kind ?? ""} options={[{ value: "", label: "Aucune" }, { value: "image", label: "Image animée" }, { value: "video", label: "Vidéo" }]}
            onValue={(kind) => opt({ intro: kind ? { kind: kind as "image" | "video", asset: scene.intro?.asset ?? "", camera: "zoom-in", showPlace: true, durationMs: 2800 } : undefined })} />
          {scene.intro && (
            <>
              <AssetField label={scene.intro.kind === "video" ? "Vidéo d'introduction" : "Image du lieu"} category={scene.intro.kind === "video" ? "videos" : "places"} value={scene.intro.asset} onChange={(asset) => opt({ intro: { ...scene.intro!, asset } })} />
              {scene.intro.kind === "image" && (
                <SelectInput label="Mouvement de caméra" value={scene.intro.camera ?? "zoom-in"} options={[
                  { value: "none", label: "Image fixe" }, { value: "zoom-in", label: "Zoom avant" }, { value: "zoom-out", label: "Zoom arrière" },
                  { value: "pan-left", label: "Panoramique gauche" }, { value: "pan-right", label: "Panoramique droite" },
                  { value: "pan-up", label: "Panoramique haut" }, { value: "pan-down", label: "Panoramique bas" }, { value: "parallax", label: "Parallaxe" },
                ]} onValue={(camera) => opt({ intro: { ...scene.intro!, camera: camera as NonNullable<Scene["intro"]>["camera"] } })} />
              )}
              <NumberInput label="Durée (ms)" min={500} max={15000} value={scene.intro.durationMs ?? 2800} onValue={(durationMs) => opt({ intro: { ...scene.intro!, durationMs: durationMs ?? 2800 } })} />
              <Check label="Afficher le nom du lieu" checked={!!scene.intro.showPlace} onChange={(showPlace) => opt({ intro: { ...scene.intro!, showPlace } })} />
              <Check label="Afficher le moment" checked={!!scene.intro.showTime} onChange={(showTime) => opt({ intro: { ...scene.intro!, showTime } })} />
            </>
          )}
          <SelectInput label="Transition" value={scene.transition?.kind ?? "fade"} options={[{ value: "cut", label: "Coupe" }, { value: "fade", label: "Fondu" }, { value: "crossfade", label: "Fondu enchaîné" }]}
            onValue={(kind) => opt({ transition: { kind: kind as "cut" | "fade" | "crossfade", durationMs: scene.transition?.durationMs ?? 600 } })} />
        </div>
      )}

      {(focus === "all" || focus === "sons") && (
        <div className="grid gap-3 md:grid-cols-2">
          <AssetField label="Musique" category="music" value={music.asset ?? scene.audio} onChange={(asset) => { setTrack("music", { asset, mode: music.mode ?? "replace" }); opt({ audio: asset || undefined, soundtrack: { ...scene.soundtrack, music: { ...music, asset, mode: music.mode ?? "replace" } } }); }} />
          <SelectInput label="Musique à l'arrivée" value={music.mode ?? "replace"} options={[
            { value: "continue", label: "Continuer la musique" }, { value: "replace", label: "Remplacer la musique" },
            { value: "crossfade", label: "Transition progressive" }, { value: "stop", label: "Arrêter la musique" },
          ]} onValue={(mode) => setTrack("music", { mode })} />
          <NumberInput label="Volume de la musique" min={0} max={100} value={Math.round((music.volume ?? 0.55) * 100)} onValue={(v) => setTrack("music", { volume: (v ?? 55) / 100 })} />
          <NumberInput label="Fondu d'entrée (ms)" min={0} max={8000} value={music.fadeInMs ?? 0} onValue={(fadeInMs) => setTrack("music", { fadeInMs: fadeInMs ?? 0 })} />
          <AssetField label="Ambiance" category="ambience" value={ambience.asset} onChange={(asset) => setTrack("ambience", { asset, mode: asset ? "replace" : "stop" })} />
          <NumberInput label="Volume de l'ambiance" min={0} max={100} value={Math.round((ambience.volume ?? 0.4) * 100)} onValue={(v) => setTrack("ambience", { volume: (v ?? 40) / 100 })} />
          <AssetField label="Effet sonore au début" category="sfx" value={scene.soundtrack?.sfx?.[0]?.asset} onChange={(asset) => opt({ soundtrack: { ...scene.soundtrack, sfx: asset ? [{ id: "sfx-1", asset, at: "scene", volume: 0.8 }] : [] } })} />
        </div>
      )}

      {(focus === "all" || focus === "tenues") && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-cream-300">Pour le personnage principal, « Le joueur choisit » ouvre le dressing. Pour les autres personnages, imposez un look déjà préparé.</p>
          {doc.characters.map((character) => {
            const cue = scene.outfits?.[character.id];
            const options = character.isPlayable
              ? [{ value: "free", label: "Libre" }, { value: "choose", label: "Le joueur choisit" }, ...(cue?.mode === "forced" || cue?.mode === "reference" ? [{ value: cue.mode, label: cue.mode === "forced" ? "Imposée" : "Référence" }] : [])]
              : [{ value: "free", label: "Libre" }, { value: "forced", label: "Imposée" }, { value: "reference", label: "Référence" }];
            return (
              <div key={character.id} className="grid gap-2 rounded-xl bg-ink-950/40 p-3 md:grid-cols-3">
                <p className="self-center text-sm font-semibold">{character.name}{character.isPlayable ? " · personnage principal" : ""}</p>
                <SelectInput label="Tenue" value={cue?.mode ?? "free"} options={options}
                  onValue={(mode) => {
                    const outfits = { ...scene.outfits };
                    if (mode === "free") delete outfits[character.id];
                    else if (mode === "choose") outfits[character.id] = { mode: "choose" };
                    else outfits[character.id] = { mode: mode as SceneOutfit["mode"], appearance: cue?.appearance ?? character.appearance, sprite: cue?.sprite };
                    opt({ outfits });
                  }} />
                {cue && (cue.mode === "forced" || cue.mode === "reference") && (
                  <SelectInput label="Look" value={cue.appearance?.lookId ?? ""} options={[{ value: "", label: "Look actuel du personnage" }, ...looks.map((look) => ({ value: look.id, label: look.name }))]}
                    onValue={(lookId) => opt({ outfits: { ...scene.outfits, [character.id]: { ...cue, appearance: { ...(cue.appearance ?? character.appearance), lookId: lookId || undefined } } } })} />
                )}
                {cue && cue.mode !== "free" && cue.mode !== "choose" && (
                  <AssetField label="Illustration de cette tenue" category="characters" value={cue.sprite} onChange={(sprite) => opt({ outfits: { ...scene.outfits, [character.id]: { ...cue, sprite } } })} />
                )}
              </div>
            );
          })}
        </div>
      )}

      {(focus === "all" || focus === "transitions") && scene.stage && (
        <div className="flex flex-col gap-2">
          <p className="text-xs font-semibold text-cream-300">Animations des personnages</p>
          {scene.stage.characters.map((staged, index) => (
            <div key={staged.characterId} className="grid gap-2 md:grid-cols-2">
              <SelectInput label={doc.characters.find((c) => c.id === staged.characterId)?.name ?? "Personnage"} value={staged.animation ?? "breathe"}
                options={[{ value: "none", label: "Aucune" }, { value: "breathe", label: "Respiration" }, { value: "talk", label: "Parole" }, { value: "enter", label: "Entrée" }, { value: "exit", label: "Sortie" }, { value: "surprise", label: "Surprise" }, { value: "joy", label: "Joie" }, { value: "sad", label: "Tristesse" }, { value: "angry", label: "Colère" }]}
                onValue={(animation) => {
                  const characters = scene.stage!.characters.map((c, i) => i === index ? { ...c, animation: animation as StageCharacter["animation"] } : c);
                  set({ ...scene, stage: { ...scene.stage!, characters } });
                }} />
              <NumberInput label="Durée (ms)" min={200} max={4000} value={staged.animationMs ?? 800} onValue={(animationMs) => {
                const characters = scene.stage!.characters.map((c, i) => i === index ? { ...c, animationMs: animationMs ?? 800 } : c);
                set({ ...scene, stage: { ...scene.stage!, characters } });
              }} />
            </div>
          ))}
          <TextInput label="Variable de nom" hint="Dans un dialogue : Bonjour, {player_name}." value="{player_name}" onValue={() => undefined} />
          <Btn variant="ghost" onClick={() => undefined}>Les animations de niveau 1 s&apos;appliquent aux illustrations existantes.</Btn>
        </div>
      )}
    </div>
  );
}
