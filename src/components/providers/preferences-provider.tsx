"use client";

import { MotionConfig } from "motion/react";
import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { deviceStorage } from "@/services/platform";

const STORAGE_KEY = "is:reduce-motion";
const listeners = new Set<() => void>();
let memoryValue: boolean | null = null;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return memoryValue ?? deviceStorage.get(STORAGE_KEY) === "1";
}

function setReduceMotion(value: boolean) {
  memoryValue = value;
  deviceStorage.set(STORAGE_KEY, value ? "1" : "0");
  listeners.forEach((listener) => listener());
}

const PreferencesContext = createContext({ reduceMotion: false, setReduceMotion });

export function usePreferences() {
  return useContext(PreferencesContext);
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const reduceMotion = useSyncExternalStore(subscribe, getSnapshot, () => false);

  useEffect(() => {
    document.documentElement.dataset.reduceMotion = String(reduceMotion);
  }, [reduceMotion]);

  return (
    <PreferencesContext value={{ reduceMotion, setReduceMotion }}>
      <MotionConfig reducedMotion={reduceMotion ? "always" : "user"}>{children}</MotionConfig>
    </PreferencesContext>
  );
}
