import { StoredImage } from "@/components/ui/stored-image";
import { CHARACTER_CANVAS, hasPlacement } from "@/engine/wardrobe/layers";
import type { GraphicLayer, OutfitSlot } from "@/engine/wardrobe/types";
import { cn } from "@/lib/cn";

/** Zone visible du gabarit, en unités du canevas 400 × 1000. */
export interface Crop {
  x: number;
  y: number;
  size: number;
}

export const PORTRAIT_CROP: Crop = { x: 70, y: 30, size: 260 };

export const SLOT_CROPS: Record<OutfitSlot, Crop> = {
  outfit: { x: -170, y: 230, size: 740 },
  shoes: { x: 110, y: 820, size: 180 },
  hair: { x: 60, y: 20, size: 280 },
  head: { x: 100, y: 45, size: 200 },
  neck: { x: 130, y: 215, size: 140 },
  hand: { x: 220, y: 560, size: 140 },
  top: { x: -40, y: 220, size: 480 },
  bottom: { x: 40, y: 480, size: 420 },
  dress: { x: -170, y: 230, size: 740 },
  jacket: { x: -80, y: 200, size: 560 },
  bag: { x: 180, y: 420, size: 220 },
  glasses: { x: 100, y: 45, size: 200 },
};

interface LayeredCharacterProps {
  /** Calques déjà triés par `composeLayers`. */
  layers: GraphicLayer[];
  label?: string;
  /** Recadrage carré. Sans recadrage, le personnage est affiché en entier. */
  crop?: Crop;
  className?: string;
}

export function LayeredCharacter({ layers, label, crop, className }: LayeredCharacterProps) {
  const { width, height } = CHARACTER_CANVAS;
  const frame = crop
    ? {
        width: `${(width / crop.size) * 100}%`,
        height: `${(height / crop.size) * 100}%`,
        left: `${(-crop.x / crop.size) * 100}%`,
        top: `${(-crop.y / crop.size) * 100}%`,
      }
    : { inset: 0 };

  return (
    <div
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn("relative", crop && "aspect-square overflow-hidden", className)}
      style={crop ? undefined : { aspectRatio: `${width} / ${height}` }}
    >
      <div className="absolute" style={frame}>
        {layers.map((layer) => {
          const placed = hasPlacement(layer);
          const box = placed
            ? {
                left: `${((layer.x ?? 0) / width) * 100}%`,
                top: `${((layer.y ?? 0) / height) * 100}%`,
                width: `${((layer.width ?? width) / width) * 100}%`,
                height: `${((layer.height ?? height) / height) * 100}%`,
              }
            : undefined;
          const image = (
            <StoredImage
              key={`${layer.depth}:${layer.asset}`}
              asset={layer.asset}
              alt=""
              fill
              sizes="400px"
              loading="eager"
              draggable={false}
              data-layer={layer.depth}
              className="pointer-events-none object-contain select-none"
            />
          );
          return placed ? <span key={`${layer.depth}:${layer.asset}`} className="absolute" style={box}>{image}</span> : image;
        })}
      </div>
    </div>
  );
}
