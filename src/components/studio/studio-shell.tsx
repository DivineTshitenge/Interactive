"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { LogoMark } from "@/components/layout/logo";
import { useAccount } from "@/components/providers/account-provider";
import { Button, ButtonLink } from "@/components/ui/button";
import { Icon, type IconName } from "@/components/ui/icon";
import { isActiveRoute } from "@/config/navigation";
import { routes, studioRoutes } from "@/config/site";
import { localRepositories } from "@/data/local";
import type { WardrobeCatalog } from "@/data/repositories";
import { getStudioServices, type StudioServices } from "@/data/supabase";
import { toStudioError } from "@/data/supabase/studio-repository";
import { cn } from "@/lib/cn";
import { checkStudioAccess } from "@/services/auth/access";
import { loadBundled, StudioContext, type BundledStory } from "./context";
import { FeedbackProvider, useResource } from "./ui";

type Gate = { key: string; result: "granted" | "forbidden" | "not_installed" | "error" };

function GateCard({ children, busy }: { children: ReactNode; busy?: boolean }) {
  return (
    <main aria-busy={busy} className="kuba-pattern grid min-h-dvh place-items-center p-5">
      <div className="w-full max-w-md rounded-3xl border border-white/10 bg-ink-900 p-8 text-center shadow-2xl">
        <LogoMark className="mx-auto size-12" />
        <p className="mt-6 flex items-center justify-center gap-2 text-xs font-bold tracking-[0.2em] text-ember-300 uppercase">
          <Icon name="lock" className="size-4" /> Accès réservé
        </p>
        <h1 className="mt-3 font-display text-3xl">Studio de création</h1>
        {children}
      </div>
    </main>
  );
}

const GateText = ({ children }: { children: ReactNode }) => <p className="mt-4 text-sm leading-relaxed text-cream-300">{children}</p>;
const HomeLink = () => (
  <ButtonLink href={routes.home} variant="secondary">
    <Icon name="arrowLeft" className="size-4" /> Retour à l&apos;accueil
  </ButtonLink>
);
const Checking = () => <GateCard busy><GateText>Vérification de vos droits…</GateText></GateCard>;

/**
 * Affiche le Studio seulement si PostgreSQL confirme le rôle administrateur.
 * Les données restent protégées côté serveur, quelle que soit l'interface affichée.
 */
export function StudioShell({ children }: { children: ReactNode }) {
  const { enabled, state, account, service } = useAccount();
  const pathname = usePathname();
  const [gate, setGate] = useState<Gate | null>(null);
  const [attempt, setAttempt] = useState(0);
  const accountId = account?.id ?? null;
  const key = `${accountId}:${attempt}`;

  useEffect(() => {
    const services = getStudioServices();
    if (!accountId || !services) return;
    let cancelled = false;
    checkStudioAccess(services.auth).then(
      (access) => !cancelled && setGate({ key, result: access.granted && access.session.userId === accountId ? "granted" : "forbidden" }),
      (e) => !cancelled && setGate({ key, result: toStudioError(e).code === "not_installed" ? "not_installed" : "error" }),
    );
    return () => {
      cancelled = true;
    };
  }, [accountId, key]);

  if (!enabled) {
    return <GateCard><GateText>Le Studio a besoin de Supabase. Configurez la connexion pour y accéder.</GateText><div className="mt-8"><HomeLink /></div></GateCard>;
  }
  if (state.status === "loading") return <Checking />;
  if (!account) {
    return (
      <GateCard>
        <GateText>Connectez-vous avec un compte administrateur pour accéder au Studio.</GateText>
        <div className="mt-8 flex flex-col gap-3">
          <ButtonLink href={routes.signInThen(pathname)}>Se connecter</ButtonLink>
          <HomeLink />
        </div>
      </GateCard>
    );
  }
  if (gate?.key !== key) return <Checking />;

  const retry = <Button onClick={() => setAttempt((a) => a + 1)}>Réessayer</Button>;
  switch (gate.result) {
    case "forbidden":
      return (
        <GateCard>
          <GateText>Votre compte{account.email ? ` (${account.email})` : ""} n&apos;a pas les droits nécessaires pour accéder au Studio.</GateText>
          <div className="mt-8 flex flex-col gap-3">
            {!account.isAnonymous && <Button variant="secondary" onClick={() => void service?.signOut()}>Changer de compte</Button>}
            <HomeLink />
          </div>
        </GateCard>
      );
    case "not_installed":
      return (
        <GateCard>
          <GateText>Les tables du Studio ne sont pas encore installées. Appliquez les migrations SQL du Studio dans Supabase (voir docs/STUDIO.md).</GateText>
          <div className="mt-8 flex flex-col gap-3">{retry}<HomeLink /></div>
        </GateCard>
      );
    case "error":
      return (
        <GateCard>
          <GateText>Impossible de vérifier vos droits pour le moment. Vérifiez votre connexion.</GateText>
          <div className="mt-8 flex flex-col gap-3">{retry}<HomeLink /></div>
        </GateCard>
      );
    case "granted":
      return <StudioProvider key={account.id} services={getStudioServices()!}>{children}</StudioProvider>;
  }
}

function StudioProvider({ services, children }: { services: StudioServices; children: ReactNode }) {
  const [local, setLocal] = useState<{ wardrobe: WardrobeCatalog; bundled: BundledStory[] } | null>(null);
  const categories = useResource(useCallback(() => services.studio.listCategories(), [services]));
  const mediaList = useResource(useCallback(() => services.media.list(), [services]));

  useEffect(() => {
    void Promise.all([
      localRepositories.wardrobe.getCatalog(),
      loadBundled(),
      services.wardrobeLibrary.list().catch(() => []),
      services.wardrobeLibrary.listLooks().catch(() => []),
      services.wardrobeLibrary.getBaseAsset().catch(() => ""),
    ]).then(([wardrobe, bundled, extra, looks, baseAsset]) => {
      setLocal({
        wardrobe: {
          ...wardrobe,
          items: [...wardrobe.items, ...extra.filter((item) => !wardrobe.items.some((known) => known.id === item.id))],
          looks: [...(wardrobe.looks ?? []), ...looks.filter((look) => !(wardrobe.looks ?? []).some((known) => known.id === look.id))],
          baseAsset: baseAsset || wardrobe.baseAsset,
        },
        bundled,
      });
    });
  }, [services]);

  if (!local) return <Checking />;
  return (
    <StudioContext value={{ ...services, ...local, categories, mediaList }}>
      <FeedbackProvider>
        <Frame>{children}</Frame>
      </FeedbackProvider>
    </StudioContext>
  );
}

const nav: { href: string; label: string; icon: IconName; also?: string }[] = [
  { href: studioRoutes.dashboard, label: "Tableau de bord", icon: "dashboard" },
  { href: studioRoutes.stories, label: "Histoires", icon: "stories", also: "/admin/histoire" },
  { href: studioRoutes.characters, label: "Personnages", icon: "users" },
  { href: studioRoutes.media, label: "Médiathèque", icon: "image" },
  { href: studioRoutes.wardrobe, label: "Dressing", icon: "hanger" },
  { href: studioRoutes.categories, label: "Catégories", icon: "tag" },
];

function Frame({ children }: { children: ReactNode }) {
  const pathname = usePathname().replace(/(.)\/$/, "$1");
  const { profile } = useAccount();
  if (pathname === "/admin/apercu") return <>{children}</>;

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[5.5rem_1fr] lg:grid-cols-[15rem_1fr]">
      <aside className="sticky top-0 z-30 flex items-center gap-2 border-b border-white/[0.07] bg-ink-900/95 px-2 py-2 backdrop-blur md:h-dvh md:flex-col md:items-stretch md:border-r md:border-b-0 md:px-2 md:py-5 lg:px-4">
        <Link href={studioRoutes.dashboard} className="hidden items-center justify-center gap-2.5 md:mb-6 md:flex lg:justify-start lg:px-2" aria-label="Studio, tableau de bord">
          <LogoMark className="size-8 shrink-0" />
          <span className="hidden leading-tight lg:block">
            <span className="block font-display text-lg">Studio</span>
            <span className="block text-xs text-cream-400">Interactive Stories</span>
          </span>
        </Link>
        <nav aria-label="Navigation du Studio" className="no-scrollbar flex flex-1 gap-1 overflow-x-auto md:flex-col">
          {nav.map((item) => {
            const active = item.href === studioRoutes.dashboard ? pathname === item.href : isActiveRoute(pathname, item.href) || pathname === item.also;
            return (
              <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined}
                className={cn("relative flex min-h-11 shrink-0 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition-colors md:flex-col md:gap-1 md:px-1 md:py-2.5 md:text-center md:text-[10px] md:leading-tight lg:flex-row lg:gap-3 lg:px-3 lg:text-left lg:text-sm", active ? "text-cream-50" : "text-cream-400 hover:text-cream-100")}>
                {active && <motion.span layoutId="studio-nav" className="absolute inset-0 rounded-xl bg-white/10" transition={{ type: "spring", bounce: 0.15, duration: 0.4 }} />}
                <Icon name={item.icon} className={cn("relative size-5 shrink-0", active && "text-ember-300")} />
                <span className="relative">{item.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="md:border-t md:border-white/10 md:pt-4">
          <p className="mb-2 hidden truncate px-3 text-xs text-cream-400 lg:block">{profile.displayName} · Administrateur</p>
          <Link href={routes.home} aria-label="Voir le site" title="Voir le site" className="flex min-h-11 items-center justify-center gap-3 rounded-xl px-3 text-sm font-semibold text-cream-400 hover:text-cream-50 lg:justify-start">
            <Icon name="arrowLeft" className="size-5" />
            <span className="hidden lg:inline">Voir le site</span>
          </Link>
        </div>
      </aside>
      <main className="mx-auto w-full max-w-[90rem] min-w-0 px-4 py-6 md:px-6 lg:px-8 lg:py-8">{children}</main>
    </div>
  );
}
