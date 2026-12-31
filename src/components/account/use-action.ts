"use client";

import { useState, type FormEvent } from "react";
import type { AuthResult } from "@/services/auth/account";
import type { AuthFailure } from "@/services/auth/errors";

/** État d'une action asynchrone de formulaire. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AuthFailure | null>(null);

  async function run<T>(task: () => Promise<AuthResult<T>>, onSuccess?: (value: T) => void) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await task();
    setBusy(false);
    if (result.ok) onSuccess?.(result.value);
    else setError(result.error);
  }

  return { busy, error, setError, run };
}

export function formValues(event: FormEvent<HTMLFormElement>): Record<string, string> {
  event.preventDefault();
  return Object.fromEntries([...new FormData(event.currentTarget)].map(([k, v]) => [k, String(v)]));
}
