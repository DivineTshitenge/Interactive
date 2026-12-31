"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { LogoMark } from "@/components/layout/logo";
import { useAccount } from "@/components/providers/account-provider";
import { ButtonLink } from "@/components/ui/button";
import { routes } from "@/config/site";
import { supabaseConfigState } from "@/services/supabase/config";

export const unavailableMessage =
  supabaseConfigState.status === "invalid"
    ? "La configuration du service de comptes est invalide. Votre progression reste enregistrée sur cet appareil."
    : "Les comptes joueurs ne sont pas encore activés sur cette installation. Votre progression reste enregistrée sur cet appareil.";

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return <Link href={href} className="font-semibold text-ember-300 underline-offset-4 hover:text-gold-300 hover:underline">{children}</Link>;
}

/** Cadre commun des écrans de compte. Gère le chargement et l'absence de configuration. */
export function AuthCard({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  const { enabled, state } = useAccount();
  return (
    <div className="container-page flex justify-center pt-8 md:pt-14">
      <div className="kuba-pattern w-full max-w-md rounded-3xl border border-white/10 bg-ink-900 p-6 shadow-2xl sm:p-8">
        <LogoMark className="mx-auto size-10" />
        <h1 className="mt-4 text-center font-display text-3xl">{title}</h1>
        {!enabled ? (
          <div className="mt-4 flex flex-col gap-6 text-center">
            <p className="text-sm leading-relaxed text-cream-300">{unavailableMessage}</p>
            <ButtonLink href={routes.stories}>Explorer les histoires</ButtonLink>
          </div>
        ) : state.status === "loading" ? (
          <p className="mt-6 text-center text-sm text-cream-400" aria-busy="true">Chargement…</p>
        ) : (
          <>
            {description && <p className="mt-3 text-center text-sm leading-relaxed text-cream-300">{description}</p>}
            <div className="mt-6 flex flex-col gap-5">{children}</div>
          </>
        )}
      </div>
    </div>
  );
}
