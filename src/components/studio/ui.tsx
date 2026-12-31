"use client";

import { motion } from "motion/react";
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FormMessage } from "@/components/ui/field";
import { Icon, type IconName } from "@/components/ui/icon";
import { editorialStatusLabels } from "@/config/labels";
import { describeStudioError } from "@/data/supabase/studio-repository";
import { cn } from "@/lib/cn";
import type { EditorialStatus } from "@/studio/model";

export const inputClass =
  "min-h-10 w-full min-w-0 rounded-xl border border-white/10 bg-ink-950/70 px-3 text-sm text-cream-50 placeholder:text-cream-400/70 focus:border-ember-400/70 focus:outline-none disabled:opacity-50";

export function Btn({ variant = "secondary", icon, children, ...props }: ComponentProps<typeof Button> & { icon?: IconName }) {
  return (
    <Button size="sm" variant={variant} {...props}>
      {icon && <Icon name={icon} className="size-4 shrink-0" />}
      {children}
    </Button>
  );
}

export function IconBtn({ icon, label, danger, className, ...props }: Omit<ComponentProps<"button">, "children"> & { icon: IconName; label: string; danger?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn("grid size-9 shrink-0 place-items-center rounded-lg text-cream-400 transition hover:bg-white/10 disabled:opacity-25 disabled:hover:bg-transparent", danger ? "hover:text-red-300" : "hover:text-cream-50", className)}
      {...props}
    >
      <Icon name={icon} className="size-4" />
    </button>
  );
}

export function MoveButtons({ index, count, label, onMove }: { index: number; count: number; label: string; onMove: (from: number, to: number) => void }) {
  return (
    <span className="flex">
      <IconBtn icon="up" label={`Monter ${label}`} disabled={index === 0} onClick={() => onMove(index, index - 1)} />
      <IconBtn icon="down" label={`Descendre ${label}`} disabled={index === count - 1} onClick={() => onMove(index, index + 1)} />
    </span>
  );
}

export function Header({ title, description, children }: { title: string; description?: string; children?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="font-display text-3xl tracking-tight">{title}</h1>
        {description && <p className="mt-1.5 text-sm text-cream-400">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

export function Panel({ title, description, action, children, className }: { title?: string; description?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0 rounded-2xl border border-white/[0.07] bg-ink-900 p-4 md:p-5", className)}>
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            {title && <h2 className="font-display text-xl">{title}</h2>}
            {description && <p className="mt-1 text-sm text-cream-400">{description}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

const statusTones: Record<EditorialStatus, string> = {
  draft: "bg-white/10 text-cream-300",
  in_review: "bg-gold-400/15 text-gold-300",
  published: "bg-malachite-400/15 text-malachite-300",
};

export function StatusBadge({ status }: { status: EditorialStatus }) {
  return <span className={cn("inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold", statusTones[status])}>{editorialStatusLabels[status]}</span>;
}

export function Labeled({ label, hint, children, className }: { label: string; hint?: string; children: (id: string) => ReactNode; className?: string }) {
  const id = useId();
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={id} className="mb-1 block text-xs font-semibold text-cream-300">{label}</label>
      {children(id)}
      {hint && <p className="mt-1 text-xs text-cream-400">{hint}</p>}
    </div>
  );
}

type Common = { label: string; hint?: string; className?: string };

export function TextInput({ label, hint, className, value, onValue, ...props }: Common & Omit<ComponentProps<"input">, "value" | "onChange"> & { value: string; onValue: (v: string) => void }) {
  return (
    <Labeled label={label} hint={hint} className={className}>
      {(id) => <input id={id} className={inputClass} value={value} onChange={(e) => onValue(e.target.value)} {...props} />}
    </Labeled>
  );
}

export function TextArea({ label, hint, className, value, onValue, rows = 3, ...props }: Common & Omit<ComponentProps<"textarea">, "value" | "onChange"> & { value: string; onValue: (v: string) => void }) {
  return (
    <Labeled label={label} hint={hint} className={className}>
      {(id) => <textarea id={id} rows={rows} className={cn(inputClass, "resize-y py-2 leading-relaxed")} value={value} onChange={(e) => onValue(e.target.value)} {...props} />}
    </Labeled>
  );
}

export type Option = { value: string; label: string; group?: string };

export function optionsOf(labels: Record<string, string>): Option[] {
  return Object.entries(labels).map(([value, label]) => ({ value, label }));
}

export function Select({ value, onValue, options, className, ...props }: Omit<ComponentProps<"select">, "value" | "onChange"> & { value: string; onValue: (v: string) => void; options: Option[] }) {
  const known = options.some((o) => o.value === value);
  const groups = [...new Set(options.map((o) => o.group))];
  const render = (list: Option[]) => list.map((o) => <option key={o.value} value={o.value}>{o.label}</option>);
  return (
    <select className={cn(inputClass, "[&>option]:bg-ink-900 [&_optgroup]:bg-ink-900", className)} value={value} onChange={(e) => onValue(e.target.value)} {...props}>
      {!known && <option value={value}>{value ? `Introuvable (${value})` : "Choisir…"}</option>}
      {groups.map((g) => (g ? <optgroup key={g} label={g}>{render(options.filter((o) => o.group === g))}</optgroup> : render(options.filter((o) => !o.group))))}
    </select>
  );
}

export function SelectInput({ label, hint, className, ...props }: Common & ComponentProps<typeof Select>) {
  return (
    <Labeled label={label} hint={hint} className={className}>
      {(id) => <Select id={id} {...props} />}
    </Labeled>
  );
}

/** Champ numérique qui tolère une saisie intermédiaire (« - », vide). */
export function NumberField({ value, onValue, optional, fallback = 0, className, ...props }: Omit<ComponentProps<"input">, "value" | "onChange"> & {
  value: number | null | undefined;
  onValue: (v: number | undefined) => void;
  optional?: boolean;
  fallback?: number;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      type="number"
      inputMode="numeric"
      className={cn(inputClass, "tabular-nums", className)}
      value={draft ?? (value ?? "")}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        if (raw === "") {
          if (optional) onValue(undefined);
        } else if (Number.isFinite(Number(raw))) onValue(Math.round(Number(raw)));
      }}
      onBlur={() => {
        if (draft === "" && !optional) onValue(fallback);
        setDraft(null);
      }}
      {...props}
    />
  );
}

export function NumberInput({ label, hint, className, ...props }: Common & ComponentProps<typeof NumberField>) {
  return (
    <Labeled label={label} hint={hint} className={className}>
      {(id) => <NumberField id={id} {...props} />}
    </Labeled>
  );
}

export function Check({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="flex min-h-9 cursor-pointer items-start gap-2.5 py-2 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-ember-400" />
      <span>
        {label}
        {hint && <span className="block text-xs text-cream-400">{hint}</span>}
      </span>
    </label>
  );
}

export function SearchInput({ value, onValue, label }: { value: string; onValue: (v: string) => void; label: string }) {
  return (
    <label className="relative block min-w-48 flex-1">
      <span className="sr-only">{label}</span>
      <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-cream-400" />
      <input type="search" value={value} onChange={(e) => onValue(e.target.value)} placeholder={label} className={cn(inputClass, "pl-9")} />
    </label>
  );
}

export const matches = (query: string, ...values: (string | undefined)[]) => {
  const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return !query.trim() || norm(values.join(" ")).includes(norm(query.trim()));
};

export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: { value: T; label: string; icon?: IconName; badge?: number }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="no-scrollbar flex gap-1 overflow-x-auto border-b border-white/10 md:flex-wrap">
      {tabs.map((t) => {
        const active = t.value === value;
        return (
          <button key={t.value} type="button" role="tab" aria-selected={active} onClick={() => onChange(t.value)}
            className={cn("relative flex min-h-11 shrink-0 items-center gap-2 px-3 text-sm font-semibold transition-colors", active ? "text-cream-50" : "text-cream-400 hover:text-cream-100")}>
            {t.icon && <Icon name={t.icon} className="size-4" />}
            {t.label}
            {!!t.badge && <span className="rounded-full bg-ember-600/30 px-1.5 text-xs text-ember-300">{t.badge}</span>}
            {active && <motion.span layoutId={`tab-${label}`} className="bg-ember absolute inset-x-2 bottom-0 h-0.5 rounded-full" />}
          </button>
        );
      })}
    </div>
  );
}

export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      className={cn("animate-rise-in m-auto max-h-[90dvh] w-[calc(100%-2rem)] overflow-hidden rounded-2xl border border-white/10 bg-ink-900 text-cream-50 backdrop:bg-black/70", wide ? "max-w-4xl" : "max-w-lg")}
    >
      <div className="flex max-h-[90dvh] flex-col">
        <div className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-3">
          <h2 id={id} className="font-display text-xl">{title}</h2>
          <IconBtn icon="close" label="Fermer" onClick={onClose} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-white/10 px-5 py-3">{footer}</div>}
      </div>
    </dialog>
  );
}

// --- Confirmations et notifications ------------------------------------------

interface ConfirmOptions {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  /** Texte à recopier pour confirmer. */
  requireText?: string;
  /** Simple information, sans action possible. */
  blocked?: boolean;
}

interface Feedback {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  toast: (message: string, tone?: "success" | "error") => void;
}

const FeedbackContext = createContext<Feedback | null>(null);

export function useFeedback() {
  const value = useContext(FeedbackContext);
  if (!value) throw new Error("FeedbackProvider manquant");
  return value;
}

function ConfirmDialog({ options, onDone }: { options: ConfirmOptions; onDone: (ok: boolean) => void }) {
  const [typed, setTyped] = useState("");
  const { title, message, confirmLabel = "Confirmer", danger = true, requireText, blocked } = options;
  return (
    <Modal
      title={title}
      onClose={() => onDone(false)}
      footer={
        <>
          <Btn variant="ghost" onClick={() => onDone(false)} autoFocus>{blocked ? "Fermer" : "Annuler"}</Btn>
          {!blocked && <Btn variant={danger ? "danger" : "primary"} disabled={!!requireText && typed.trim() !== requireText.trim()} onClick={() => onDone(true)}>{confirmLabel}</Btn>}
        </>
      }
    >
      <div className="text-sm leading-relaxed text-cream-300">{message}</div>
      {requireText && !blocked && <TextInput className="mt-4" label={`Saisissez « ${requireText} » pour confirmer`} value={typed} onValue={setTyped} autoComplete="off" />}
    </Modal>
  );
}

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<{ options: ConfirmOptions; resolve: (ok: boolean) => void } | null>(null);
  const [toasts, setToasts] = useState<{ id: number; message: string; tone: "success" | "error" }[]>([]);
  const counter = useRef(0);

  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => setPending({ options, resolve })), []);
  const toast = useCallback((message: string, tone: "success" | "error" = "success") => {
    const id = ++counter.current;
    setToasts((t) => [...t.slice(-2), { id, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === "error" ? 7000 : 3500);
  }, []);

  return (
    <FeedbackContext value={{ confirm, toast }}>
      {children}
      {pending && (
        <ConfirmDialog
          options={pending.options}
          onDone={(ok) => {
            pending.resolve(ok);
            setPending(null);
          }}
        />
      )}
      <div className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-[min(24rem,calc(100%-2rem))] flex-col gap-2" aria-live="polite">
        {toasts.map((t) => (
          <motion.div key={t.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="rounded-2xl bg-ink-900 shadow-xl">
            <FormMessage tone={t.tone}>{t.message}</FormMessage>
          </motion.div>
        ))}
      </div>
    </FeedbackContext>
  );
}

// --- Données -----------------------------------------------------------------

export interface Resource<T> {
  data: T | undefined;
  error: string | null;
  reload: () => Promise<void>;
  setData: (update: (data: T) => T) => void;
}

/** Charge une ressource. `load` doit être stable (useCallback). */
export function useResource<T>(load: () => Promise<T>): Resource<T> {
  const [state, setState] = useState<{ data?: T; error: string | null }>({ error: null });
  const alive = useRef(true);
  const reload = useCallback(
    () =>
      load().then(
        (data) => void (alive.current && setState({ data, error: null })),
        (e) => void (alive.current && setState((s) => ({ ...s, error: describeStudioError(e) }))),
      ),
    [load],
  );
  useEffect(() => {
    alive.current = true;
    void reload();
    return () => {
      alive.current = false;
    };
  }, [reload]);
  const setData = useCallback((update: (data: T) => T) => setState((s) => (s.data === undefined ? s : { ...s, data: update(s.data) })), []);
  return { data: state.data, error: state.error, reload, setData };
}

export function Loaded<T>({ resource, children }: { resource: Resource<T>; children: (data: T) => ReactNode }) {
  if (resource.data !== undefined) return <>{children(resource.data)}</>;
  if (resource.error) return <EmptyState icon="refresh" title="Chargement impossible" description={resource.error} action={<Btn onClick={() => void resource.reload()}>Réessayer</Btn>} />;
  return (
    <div aria-busy="true" aria-label="Chargement" className="grid gap-4 md:grid-cols-3">
      {[0, 1, 2].map((i) => <div key={i} className="h-32 animate-pulse rounded-2xl bg-ink-900" />)}
    </div>
  );
}

/** Exécute une action et signale son issue. */
export function useTask() {
  const { toast } = useFeedback();
  const [busy, setBusy] = useState(false);
  const run = async (task: () => Promise<unknown>, success?: string) => {
    setBusy(true);
    try {
      await task();
      if (success) toast(success);
      return true;
    } catch (e) {
      toast(describeStudioError(e), "error");
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}
