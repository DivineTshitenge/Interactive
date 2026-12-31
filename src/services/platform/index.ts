/**
 * Abstraction des capacités propres à l'appareil.
 * Lors du passage à Capacitor, seule cette couche sera adaptée
 * (par exemple avec @capacitor/preferences).
 */
export interface KeyValueStorage {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
  keys(prefix: string): string[];
}

export const deviceStorage: KeyValueStorage = {
  get(key) {
    try {
      return typeof window === "undefined" ? null : window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Stockage indisponible (navigation privée) : l'appelant peut relire la clé pour le détecter.
    }
  },
  remove(key) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Stockage indisponible.
    }
  },
  keys(prefix) {
    try {
      if (typeof window === "undefined") return [];
      return Object.keys(window.localStorage).filter((key) => key.startsWith(prefix));
    } catch {
      return [];
    }
  },
};

/** Repli en mémoire lorsque le navigateur refuse le stockage persistant. */
export function withMemoryFallback(storage: KeyValueStorage): KeyValueStorage {
  const memory = new Map<string, string>();
  return {
    get: (key) => memory.get(key) ?? storage.get(key),
    set(key, value) {
      storage.set(key, value);
      if (storage.get(key) === value) memory.delete(key);
      else memory.set(key, value);
    },
    remove(key) {
      memory.delete(key);
      storage.remove(key);
    },
    keys: (prefix) => [...new Set([...storage.keys(prefix), ...[...memory.keys()].filter((k) => k.startsWith(prefix))])],
  };
}

export function isOnline(): boolean {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

/** Exclusion mutuelle entre onglets, quand le navigateur la propose. */
export function withDeviceLock<T>(name: string, task: () => Promise<T>): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.locks) return navigator.locks.request(name, task) as Promise<T>;
  return task();
}
