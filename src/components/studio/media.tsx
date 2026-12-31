"use client";

import { useRef, useState } from "react";
import { AssetImage } from "@/components/ui/asset-image";
import { ChipGroup } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { FormMessage } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { StoredImage } from "@/components/ui/stored-image";
import { mediaCategoryLabels } from "@/config/labels";
import { BUNDLED_LOOKS, DEFAULT_BASE_ASSET } from "@/engine/wardrobe/looks";
import { AUDIO_ACCEPT, IMAGE_ACCEPT, VIDEO_ACCEPT, isAudio, isAudioCategory, isVideo, MEDIA_CATEGORIES, type MediaAsset, type MediaCategory, type MediaMeasures } from "@/data/supabase/media-repository";
import { describeStudioError } from "@/data/supabase/studio-repository";
import type { AssetKey } from "@/domain/common";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";
import { assetUrl } from "@/services/storage/assets";
import { useStudio, type BundledStory } from "./context";
import { Btn, Header, IconBtn, Loaded, matches, Modal, SearchInput, Select, SelectInput, TextInput, useFeedback, useTask } from "./ui";

const formatSize = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} Mo` : `${Math.max(1, Math.round(b / 1024))} Ko`);
const formatSeconds = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

function measure(file: File, audio: boolean): Promise<MediaMeasures> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const done = (m: MediaMeasures) => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(m);
    };
    const timer = setTimeout(() => done({}), 4000);
    if (audio) {
      const a = document.createElement("audio");
      a.preload = "metadata";
      a.onloadedmetadata = () => done({ durationSeconds: a.duration });
      a.onerror = () => done({});
      a.src = url;
    } else {
      const img = new Image();
      img.onload = () => done({ width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = () => done({});
      img.src = url;
    }
  });
}

function Uploader({ category, onUploaded }: { category: MediaCategory; onUploaded?: (a: MediaAsset) => void }) {
  const { media, mediaList } = useStudio();
  const { toast } = useFeedback();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [over, setOver] = useState(false);
  const audio = isAudioCategory(category);
  const video = category === "videos";

  async function send(files: File[]) {
    if (!files.length || progress) return;
    const failed: string[] = [];
    let sent = 0;
    setErrors([]);
    for (const [i, file] of files.entries()) {
      setProgress(`Envoi ${i + 1}/${files.length}…`);
      try {
        const asset = await media.upload(file, category, await measure(file, audio));
        mediaList.setData((list) => [asset, ...list]);
        sent++;
        onUploaded?.(asset);
      } catch (e) {
        failed.push(describeStudioError(e));
      }
    }
    setProgress(null);
    setErrors(failed);
    if (sent) toast(sent > 1 ? `${sent} fichiers importés.` : "Fichier importé.");
  }

  return (
    <div className="flex flex-col gap-2">
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void send([...e.dataTransfer.files]); }}
        className={cn("flex flex-wrap items-center gap-3 rounded-2xl border border-dashed p-4", over ? "border-ember-400 bg-ember-400/10" : "border-white/15 bg-ink-900/60")}
      >
        <input ref={input} type="file" multiple hidden aria-label="Fichiers à importer" accept={video ? VIDEO_ACCEPT : audio ? AUDIO_ACCEPT : IMAGE_ACCEPT}
          onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; void send(files); }} />
        <Btn variant="primary" icon="upload" disabled={!!progress} onClick={() => input.current?.click()}>{progress ?? "Importer des fichiers"}</Btn>
        <p className="min-w-48 flex-1 text-xs leading-relaxed text-cream-400">
          Vers « {mediaCategoryLabels[category]} ». Glissez-déposez ici. {video ? "MP4, WebM, 50 Mo maximum" : audio ? "MP3, OGG, WAV, WebM, M4A, AAC, 20 Mo maximum" : "PNG, JPEG, WebP, AVIF, 20 Mo maximum"}.
        </p>
      </div>
      {errors.map((e, i) => <FormMessage key={i}>{e}</FormMessage>)}
    </div>
  );
}

function Thumb({ asset, audio, video, contain }: { asset: AssetKey; audio?: boolean; video?: boolean; contain?: boolean }) {
  return (
    <div className="relative grid aspect-[4/3] place-items-center overflow-hidden rounded-xl bg-ink-800">
      {video ? <video src={assetUrl(asset)} className="h-full w-full object-cover" muted preload="metadata" /> : audio ? <Icon name="music" className="size-8 text-ember-300" /> : <StoredImage asset={asset} alt="" fill sizes="240px" draggable={false} className={contain ? "object-contain p-1" : "object-cover"} />}
    </div>
  );
}

const isCutout = (c: MediaCategory) => c !== "backgrounds" && c !== "covers";

function MediaDetails({ asset, onClose }: { asset: MediaAsset; onClose: () => void }) {
  const { media, mediaList } = useStudio();
  const { confirm } = useFeedback();
  const { busy, run } = useTask();
  const [name, setName] = useState(asset.name);
  const [category, setCategory] = useState(asset.category);
  const audio = isAudio(asset.mimeType);
  const video = isVideo(asset.mimeType);
  const changed = name.trim() !== asset.name || category !== asset.category;

  const save = () => run(async () => {
    const next = await media.update(asset.id, { name, category });
    mediaList.setData((l) => l.map((m) => (m.id === next.id ? next : m)));
    onClose();
  }, "Média mis à jour.");

  const remove = async () => {
    let usage: { title: string }[] = [];
    if (!(await run(async () => { usage = await media.usage(asset.path); }))) return;
    const ok = await confirm(usage.length
      ? { title: "Média utilisé", blocked: true, message: <>« {asset.name} » est utilisé dans : {usage.map((u) => u.title).join(", ")}. Retirez-le de ces histoires (et republiez-les si besoin) avant de le supprimer.</> }
      : { title: "Supprimer ce média ?", message: `« ${asset.name} » sera définitivement supprimé du stockage.`, confirmLabel: "Supprimer" });
    if (ok) await run(async () => {
      await media.remove(asset);
      mediaList.setData((l) => l.filter((m) => m.id !== asset.id));
      onClose();
    }, "Média supprimé.");
  };

  return (
    <Modal wide title={asset.name} onClose={onClose}
      footer={<>
        <Btn variant="ghost" icon="trash" className="mr-auto text-red-300" disabled={busy} onClick={() => void remove()}>Supprimer</Btn>
        <Btn variant="ghost" onClick={onClose}>Fermer</Btn>
        <Btn variant="primary" disabled={!changed || !name.trim() || busy} onClick={() => void save()}>Enregistrer</Btn>
      </>}>
      <div className="grid gap-5 md:grid-cols-[1fr_16rem]">
        <div className="kuba-pattern relative grid min-h-64 place-items-center overflow-hidden rounded-xl bg-ink-950 md:min-h-96">
          {video ? <video controls src={assetUrl(asset.path)} className="max-h-96 w-[90%]" /> : audio ? <audio controls src={assetUrl(asset.path)} className="w-[90%]" /> : <StoredImage asset={asset.path} alt={asset.name} fill sizes="600px" className="object-contain" />}
        </div>
        <div className="flex flex-col gap-4">
          <TextInput label="Nom" value={name} onValue={setName} maxLength={120} />
          {!audio && !video && <SelectInput label="Catégorie" value={category} onValue={(v) => setCategory(v as MediaCategory)} options={MEDIA_CATEGORIES.filter((c) => !isAudioCategory(c) && c !== "videos").map((c) => ({ value: c, label: mediaCategoryLabels[c] }))} />}
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs">
            <dt className="text-cream-400">Format</dt><dd>{asset.mimeType}</dd>
            <dt className="text-cream-400">Taille</dt><dd>{formatSize(asset.sizeBytes)}</dd>
            {asset.width && <><dt className="text-cream-400">Dimensions</dt><dd>{asset.width} × {asset.height}</dd></>}
            {asset.durationSeconds !== null && <><dt className="text-cream-400">Durée</dt><dd>{formatSeconds(asset.durationSeconds)}</dd></>}
            <dt className="text-cream-400">Ajouté</dt><dd>{formatDateTime(asset.createdAt)}</dd>
            <dt className="text-cream-400">Chemin</dt><dd className="break-all">{asset.path}</dd>
          </dl>
        </div>
      </div>
    </Modal>
  );
}

export function MediaLibrary() {
  const { mediaList } = useStudio();
  const [filter, setFilter] = useState<MediaCategory | "all">("all");
  const [target, setTarget] = useState<MediaCategory>("backgrounds");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<MediaAsset | null>(null);
  const category = filter === "all" ? target : filter;

  return (
    <>
      <Header title="Médiathèque" description="Images et sons stockés dans Supabase Storage." />
      <Loaded resource={mediaList}>
        {(list) => {
          const shown = list.filter((m) => (filter === "all" || m.category === filter) && matches(query, m.name));
          return (
            <div className="flex flex-col gap-4">
              <ChipGroup label="Catégories de médias" className="flex-wrap" value={filter} onChange={setFilter}
                options={[{ value: "all" as const, label: `Tout (${list.length})` }, ...MEDIA_CATEGORIES.map((c) => ({ value: c, label: `${mediaCategoryLabels[c]} (${list.filter((m) => m.category === c).length})` }))]} />
              <div className="flex flex-wrap items-center gap-2">
                <SearchInput label="Rechercher un média" value={query} onValue={setQuery} />
                {filter === "all" && (
                  <div className="w-52"><Select aria-label="Catégorie d'import" value={target} onValue={(v) => setTarget(v as MediaCategory)} options={MEDIA_CATEGORIES.map((c) => ({ value: c, label: `Importer dans : ${mediaCategoryLabels[c]}` }))} /></div>
                )}
              </div>
              <Uploader key={category} category={category} />
              {shown.length === 0 ? (
                <EmptyState icon="image" title="Aucun média" description={query ? "Aucun média ne correspond à votre recherche." : "Importez vos premiers fichiers pour les utiliser dans vos histoires."} />
              ) : (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                  {shown.map((m) => (
                    <li key={m.id}>
                      <button type="button" onClick={() => setOpen(m)} className="block w-full rounded-2xl border border-white/[0.07] bg-ink-900 p-2 text-left transition hover:border-ember-400/50">
                        <Thumb asset={m.path} audio={isAudio(m.mimeType)} video={isVideo(m.mimeType)} contain={isCutout(m.category)} />
                        <span className="mt-2 block truncate px-1 text-sm font-semibold">{m.name}</span>
                        <span className="block truncate px-1 pb-1 text-xs text-cream-400">{mediaCategoryLabels[m.category]} · {m.durationSeconds !== null ? formatSeconds(m.durationSeconds) : formatSize(m.sizeBytes)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {open && <MediaDetails asset={open} onClose={() => setOpen(null)} />}
            </div>
          );
        }}
      </Loaded>
    </>
  );
}

/** Illustrations livrées avec l'application, réutilisables en lecture seule. */
function bundledAssets(bundled: BundledStory[], category: MediaCategory) {
  if (category === "characters") return [{ path: DEFAULT_BASE_ASSET, name: "Illustration de base" }, ...BUNDLED_LOOKS.map((look) => ({ path: look.asset, name: look.name }))];
  if (category === "covers") return bundled.flatMap(({ story }) => [{ path: story.coverAsset, name: `${story.title} (couverture)` }, { path: story.bannerAsset, name: `${story.title} (bannière)` }]);
  if (category === "backgrounds") {
    const seen = new Set<string>();
    return bundled.flatMap(({ story, narrative }) => {
      const stages = narrative?.chapters.flatMap((c) => Object.values(c.scenes).flatMap((s) => [s.stage, ...Object.values(s.nodes).map((n) => n.stage)])) ?? [];
      return [story.backdropAsset, ...stages.flatMap((s) => s?.background ?? [])].filter((p) => !seen.has(p) && seen.add(p)).map((path, i) => ({ path, name: `${story.title}${i ? ` ${i + 1}` : ""}` }));
    });
  }
  return [];
}

export function MediaPicker({ category, onPick, onClose }: { category: MediaCategory; onPick: (asset: AssetKey, name: string) => void; onClose: () => void }) {
  const { mediaList, bundled } = useStudio();
  const audio = isAudioCategory(category);
  const video = category === "videos";
  const [filter, setFilter] = useState<MediaCategory | "all">(category);
  const [query, setQuery] = useState("");
  const pick = (path: string, name: string) => { onPick(path, name); onClose(); };
  const grid = (items: { path: string; name: string }[], contain: boolean) => (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
      {items.map((m) => (
        <li key={m.path}>
          <button type="button" onClick={() => pick(m.path, m.name)} className="block w-full rounded-xl p-1 text-left ring-ember-400 transition hover:ring-2">
            <Thumb asset={m.path} audio={audio} video={video} contain={contain} />
            <span className="mt-1 block truncate px-1 text-xs">{m.name}</span>
          </button>
        </li>
      ))}
    </ul>
  );
  const extra = bundledAssets(bundled, filter === "all" ? category : filter).filter((m) => matches(query, m.name));

  return (
    <Modal wide title={`Choisir : ${mediaCategoryLabels[category]}`} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <Uploader category={filter === "all" ? category : filter} onUploaded={(a) => pick(a.path, a.name)} />
        <div className="flex flex-wrap gap-2">
          <SearchInput label="Rechercher" value={query} onValue={setQuery} />
          {!audio && <div className="w-48"><Select aria-label="Catégorie" value={filter} onValue={(v) => setFilter(v as MediaCategory | "all")} options={[{ value: "all", label: "Toutes les images" }, ...MEDIA_CATEGORIES.filter((c) => c !== "sounds").map((c) => ({ value: c, label: mediaCategoryLabels[c] }))]} /></div>}
        </div>
        <Loaded resource={mediaList}>
          {(list) => {
            const shown = list.filter((m) => (video ? isVideo(m.mimeType) : audio ? isAudio(m.mimeType) : !isAudio(m.mimeType) && !isVideo(m.mimeType)) && (filter === "all" || m.category === filter) && matches(query, m.name));
            return shown.length ? grid(shown, filter !== "all" && isCutout(filter)) : <p className="py-4 text-center text-sm text-cream-400">Aucun média importé dans cette catégorie.</p>;
          }}
        </Loaded>
        {extra.length > 0 && (
          <div>
            <h3 className="mb-2 text-xs font-bold tracking-wider text-cream-400 uppercase">Illustrations fournies avec l&apos;application</h3>
            {grid(extra, false)}
          </div>
        )}
      </div>
    </Modal>
  );
}

export function AssetField({ label, hint, value, onChange, category, aspect = "aspect-video", className, required }: {
  label: string; hint?: string; value: AssetKey | undefined; onChange: (v: string) => void; category: MediaCategory; aspect?: string; className?: string; required?: boolean;
}) {
  const { mediaList, bundled } = useStudio();
  const [open, setOpen] = useState(false);
  const audio = isAudioCategory(category);
  const video = category === "videos";
  const known = value && (mediaList.data?.find((m) => m.path === value) ?? (value.startsWith("media/") ? undefined : bundledAssets(bundled, category).find((m) => m.path === value)));
  const name = value ? (known ? known.name : value.split("/").slice(-2).join("/")) : "Aucun fichier";
  return (
    <div className={cn("min-w-0", className)} role="group" aria-label={label}>
      <p className="mb-1 text-xs font-semibold text-cream-300">{label}</p>
      {!audio && !video && (
        <button type="button" onClick={() => setOpen(true)} aria-label={`${label} : choisir`} className={cn("relative mb-2 grid w-full place-items-center overflow-hidden rounded-xl border border-dashed border-white/15 bg-ink-950/60 hover:border-ember-400/60", aspect)}>
          {value ? (isCutout(category) ? <StoredImage asset={value} alt="" fill sizes="300px" className="object-contain" /> : <AssetImage asset={value} sizes="300px" />) : <Icon name="image" className="size-6 text-cream-400" />}
        </button>
      )}
      {audio && value && <audio controls preload="none" src={assetUrl(value)} className="mb-2 h-10 w-full" />}
      {video && value && <video controls preload="metadata" src={assetUrl(value)} className="mb-2 max-h-40 w-full rounded-xl" />}
      <div className="flex items-center gap-1">
        <Btn icon={audio ? "music" : "image"} onClick={() => setOpen(true)} aria-label={`${value ? "Changer" : "Choisir"} ${label.toLowerCase()}`}>{value ? "Changer" : "Choisir"}</Btn>
        <span className="min-w-0 flex-1 truncate px-1 text-xs text-cream-400" title={name}>{name}</span>
        {value && !required && <IconBtn icon="close" label={`Retirer ${label.toLowerCase()}`} onClick={() => onChange("")} />}
      </div>
      {hint && <p className="mt-1 text-xs text-cream-400">{hint}</p>}
      {open && <MediaPicker category={category} onPick={onChange} onClose={() => setOpen(false)} />}
    </div>
  );
}
