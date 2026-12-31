import type { StudioStory } from "./model";

export type SaveOutcome = { status: "saved"; revision: number; updatedAt: string } | { status: "conflict"; revision: number | null };

export type AutosaveStatus = "saved" | "pending" | "saving" | "invalid" | "error" | "conflict";

export interface AutosaveState {
  doc: StudioStory;
  status: AutosaveStatus;
  problems: string[];
}

interface Options {
  initial: StudioStory;
  save: (doc: StudioStory, expectedRevision: number) => Promise<SaveOutcome>;
  validate: (doc: StudioStory) => string[];
  describeError: (error: unknown) => string;
  delayMs?: number;
  retryMs?: number;
}

/** Copie de travail et enregistrement automatique, une écriture à la fois. */
export function createAutosave({ initial, save, validate, describeError, delayMs = 1200, retryMs = 8000 }: Options) {
  let state: AutosaveState = { doc: initial, status: "saved", problems: [] };
  let saved = initial;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> | null = null;
  let disposed = false;
  const listeners = new Set<() => void>();

  const set = (patch: Partial<AutosaveState>) => {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  };
  const schedule = (ms: number) => {
    clearTimeout(timer);
    if (!disposed) timer = setTimeout(() => void flush(), ms);
  };
  const isDirty = () => state.doc !== saved;

  async function write() {
    while (isDirty() && state.status !== "conflict") {
      const doc = state.doc;
      const problems = validate(doc);
      if (problems.length) return set({ status: "invalid", problems });
      set({ status: "saving", problems: [] });
      try {
        const result = await save(doc, saved.revision);
        if (result.status === "conflict") return set({ status: "conflict", problems: [] });
        const meta = { revision: result.revision, updatedAt: result.updatedAt };
        saved = { ...doc, ...meta };
        set({ doc: state.doc === doc ? saved : { ...state.doc, ...meta } });
      } catch (error) {
        set({ status: "error", problems: [describeError(error)] });
        return schedule(retryMs);
      }
    }
    if (state.status !== "conflict") set({ status: "saved", problems: [] });
  }

  /** Enregistre immédiatement. Renvoie vrai si tout est enregistré. */
  async function flush(): Promise<boolean> {
    clearTimeout(timer);
    while (running) await running;
    if (isDirty()) {
      running = write().finally(() => {
        running = null;
      });
      await running;
    }
    return !isDirty();
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    isDirty,
    flush,
    update(change: (doc: StudioStory) => StudioStory) {
      const doc = change(state.doc);
      if (doc === state.doc) return;
      if (state.status === "conflict") return set({ doc });
      set({ doc, status: running ? "saving" : "pending" });
      schedule(delayMs);
    },
    /** Remplace la copie locale par la version du serveur. */
    reset(doc: StudioStory) {
      clearTimeout(timer);
      saved = doc;
      set({ doc, status: "saved", problems: [] });
    },
    /** Écrase la version du serveur après un conflit. */
    overwrite(revision: number) {
      saved = { ...saved, revision };
      set({ doc: { ...state.doc, revision }, status: "pending" });
      return flush();
    },
    activate() {
      disposed = false;
      if (isDirty()) schedule(delayMs);
    },
    /** En quittant l'éditeur, la dernière modification est envoyée sans attendre. */
    dispose() {
      disposed = true;
      clearTimeout(timer);
      if (isDirty()) void flush();
    },
  };
}

export type Autosave = ReturnType<typeof createAutosave>;
