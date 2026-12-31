"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui/icon";
import { isActiveRoute, mainNavigation } from "@/config/navigation";
import { routes } from "@/config/site";
import { cn } from "@/lib/cn";

const spring = { type: "spring", bounce: 0.2, duration: 0.5 } as const;

export function DesktopNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Navigation principale" className="hidden items-center gap-1 lg:flex">
      {mainNavigation.map((item) => {
        const active = isActiveRoute(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn("relative rounded-full px-4 py-2 text-sm font-semibold transition-colors", active ? "text-cream-50" : "text-cream-400 hover:text-cream-50")}
          >
            {active && <motion.span layoutId="desktop-nav" className="absolute inset-0 rounded-full bg-white/10" transition={spring} />}
            <span className="relative">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Navigation principale" className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-ink-950/85 backdrop-blur-xl lg:hidden">
      <ul className="mx-auto grid max-w-xl grid-cols-5">
        {mainNavigation.map((item) => {
          const active = isActiveRoute(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn("relative flex h-[4.25rem] flex-col items-center justify-center gap-1 px-0.5 text-center text-[10.5px] leading-tight font-semibold transition-colors", active ? "text-ember-300" : "text-cream-400")}
              >
                {active && <motion.span layoutId="bottom-nav" className="bg-ember absolute top-0 h-0.5 w-8 rounded-full" transition={spring} />}
                <Icon name={item.icon} className="size-[22px]" />
                <span>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function ShopLink() {
  const active = isActiveRoute(usePathname(), routes.shop);
  return (
    <Link
      href={routes.shop}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-h-10 items-center gap-2 rounded-full border px-3.5 text-sm font-bold transition-colors",
        active ? "border-gold-400 bg-gold-400/20 text-gold-300" : "border-gold-400/30 bg-gold-400/10 text-gold-300 hover:bg-gold-400/20",
      )}
    >
      <Icon name="diamond" className="size-4" />
      Boutique
    </Link>
  );
}
