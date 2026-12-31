"use client";

import { LayeredCharacter } from "@/components/character/layered-character";
import { ambianceStyles } from "@/components/reader/stage";
import { AssetImage } from "@/components/ui/asset-image";
import { StoredImage } from "@/components/ui/stored-image";
import type { Ambiance, Stage, StageCharacter, StagePosition } from "@/engine/narrative/types";
import { buildCast, resolveCastVisual } from "@/engine/wardrobe/cast";
import { cn } from "@/lib/cn";
import { toCharacter } from "@/studio/model";
import { useStudio } from "../context";
import { AssetField } from "../media";
import { Btn, IconBtn, optionsOf, Select } from "../ui";
import { defaultBackground } from "./chapter-helpers";
import { withOptional } from "./editor-context";
import { useScope } from "./logic";

const positionLabels: Record<StagePosition, string> = { left: "Gauche", center: "Centre", right: "Droite" };
const left: Record<StagePosition, string> = { left: "left-[25%]", center: "left-1/2", right: "left-[75%]" };

export function StagePreview({ stage, ambiance }: { stage: Stage; ambiance?: Ambiance }) {
  const { doc } = useScope();
  const { wardrobe } = useStudio();
  const cast = buildCast(doc.characters.map(toCharacter), wardrobe);
  return (
    <div className="relative aspect-video overflow-hidden rounded-xl bg-ink-800" aria-label="Aperçu de la mise en scène" role="img">
      <AssetImage asset={stage.background || defaultBackground(doc)} sizes="500px" />
      {ambiance && <div className={cn("absolute inset-0", ambianceStyles[ambiance])} />}
      {stage.characters.map((sc) => {
        const member = cast.find((m) => m.id === sc.characterId);
        const visual = member && resolveCastVisual(member, sc);
        if (!member) return null;
        return (
          <div key={sc.characterId} className={cn("absolute top-[10%] bottom-0 -translate-x-1/2", left[sc.position], visual?.kind === "image" && "w-[40%]")}>
            {visual?.kind === "layers" && <LayeredCharacter layers={visual.layers} className="h-[150%]" />}
            {visual?.kind === "image" && <StoredImage asset={visual.asset} alt="" fill sizes="200px" className="object-contain object-bottom" />}
            {!visual && <span className="mt-8 block rounded-full bg-ink-950/80 px-2 py-1 text-xs whitespace-nowrap">{member.name}</span>}
          </div>
        );
      })}
    </div>
  );
}

export function StageEditor({ stage, onChange, ambiance }: { stage: Stage; onChange: (s: Stage) => void; ambiance?: Ambiance }) {
  const { doc } = useScope();
  const set = (i: number, c: StageCharacter) => onChange({ ...stage, characters: stage.characters.map((x, n) => (n === i ? c : x)) });
  const free = doc.characters.filter((c) => !stage.characters.some((s) => s.characterId === c.id));
  const add = () => {
    const position = (["center", "left", "right"] as const).find((p) => !stage.characters.some((s) => s.position === p)) ?? "center";
    onChange({ ...stage, characters: [...stage.characters, { characterId: free[0].id, position }] });
  };
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="flex flex-col gap-3">
        <StagePreview stage={stage} ambiance={ambiance} />
        <AssetField label="Arrière-plan" hint="Sans image, le décor par défaut de l'histoire est utilisé." category="backgrounds" aspect="hidden" value={stage.background} onChange={(background) => onChange({ ...stage, background })} />
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <p className="text-xs font-semibold text-cream-300">Personnages sur scène</p>
        {stage.characters.map((sc, i) => {
          const c = doc.characters.find((x) => x.id === sc.characterId);
          const variant = (key: "expression" | "pose", list = c?.visuals[key === "pose" ? "poses" : "expressions"], label: string) =>
            (list?.length || sc[key]) ? (
              <div className="min-w-28 flex-1"><Select aria-label={label} value={sc[key] ?? ""} options={[{ value: "", label: `${label} : défaut` }, ...(list ?? []).map((v) => ({ value: v.id, label: v.label }))]} onValue={(v) => set(i, withOptional(sc, { [key]: v }))} /></div>
            ) : null;
          return (
            <div key={i} className="flex flex-wrap items-center gap-2 rounded-xl bg-ink-950/50 p-2">
              <div className="min-w-28 flex-1"><Select aria-label="Personnage" value={sc.characterId} options={doc.characters.filter((x) => x.id === sc.characterId || free.includes(x)).map((x) => ({ value: x.id, label: x.name }))} onValue={(characterId) => set(i, { characterId, position: sc.position })} /></div>
              <div className="w-26"><Select aria-label="Position" value={sc.position} options={optionsOf(positionLabels)} onValue={(p) => set(i, { ...sc, position: p as StagePosition })} /></div>
              <IconBtn icon="close" label={`Retirer ${c?.name ?? "le personnage"} de la scène`} onClick={() => onChange({ ...stage, characters: stage.characters.filter((_, n) => n !== i) })} />
              {variant("expression", undefined, "Expression")}
              {variant("pose", undefined, "Pose")}
            </div>
          );
        })}
        <Btn icon="plus" className="self-start" disabled={!free.length || stage.characters.length >= 3} onClick={add}>Placer un personnage</Btn>
        {!doc.characters.length && <p className="text-xs text-cream-400">Créez d&apos;abord des personnages.</p>}
      </div>
    </div>
  );
}
