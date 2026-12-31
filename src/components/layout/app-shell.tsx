import type { ReactNode } from "react";
import { siteConfig } from "@/config/site";
import { isDemoContent } from "@/data";
import { Logo } from "./logo";
import { BottomNav, DesktopNav, ShopLink } from "./navigation";

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <>
      <a href="#contenu" className="sr-only z-50 rounded-full bg-cream-50 px-4 py-2 text-ink-950 focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        Aller au contenu
      </a>
      <header className="pt-safe sticky top-0 z-40 border-b border-white/5 bg-ink-950/75 backdrop-blur-xl">
        <div className="container-page flex h-16 items-center justify-between gap-4">
          <Logo />
          <DesktopNav />
          <ShopLink />
        </div>
      </header>
      <main id="contenu" className="min-h-[70dvh] pb-16">
        {children}
      </main>
      <footer className="border-t border-white/5 pb-24 lg:pb-0">
        <div className="container-page flex flex-col gap-2 py-8 text-sm text-cream-400 md:flex-row md:justify-between">
          <p>
            <span className="font-display text-cream-100">{siteConfig.name}</span> · {siteConfig.tagline}
          </p>
          {isDemoContent && <p>Version de prévisualisation : histoires et illustrations de démonstration.</p>}
        </div>
      </footer>
      <BottomNav />
    </>
  );
}
