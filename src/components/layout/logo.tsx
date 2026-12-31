import Link from "next/link";
import { routes, siteConfig } from "@/config/site";

export function LogoMark({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
      <path d="M20 2.500 37.500 20 20 37.500 2.500 20Z" stroke="var(--color-ember-400)" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M20 29v-9m0 0-6-7m6 7 6-7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="26" cy="13" r="2.6" fill="var(--color-ember-400)" />
    </svg>
  );
}

export function Logo() {
  return (
    <Link href={routes.home} className="flex items-center gap-2.5" aria-label={`${siteConfig.name}, accueil`}>
      <LogoMark />
      <span className="font-display text-lg leading-none tracking-tight">
        Interactive <em className="text-ember-300">Stories</em>
      </span>
    </Link>
  );
}
