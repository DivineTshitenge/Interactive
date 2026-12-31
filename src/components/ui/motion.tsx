"use client";

import { animate, inView } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";
import { usePreferences } from "@/components/providers/preferences-provider";

const ease = [0.22, 1, 0.36, 1] as const;

/**
 * Le contenu est toujours visible dans le HTML initial : les animations
 * l'agrémentent sans conditionner son affichage au chargement du JavaScript.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  return <div className="animate-page-in">{children}</div>;
}

export function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const { reduceMotion } = usePreferences();

  useEffect(() => {
    const el = ref.current;
    if (!el || reduceMotion || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Seuls les blocs encore hors écran sont préparés pour l'apparition.
    if (el.getBoundingClientRect().top < window.innerHeight) return;

    const reset = () => {
      el.style.opacity = "";
      el.style.transform = "";
    };
    el.style.opacity = "0";
    el.style.transform = "translateY(24px)";

    let animation: ReturnType<typeof animate> | undefined;
    const stop = inView(
      el,
      () => {
        animation = animate(el, { opacity: [0, 1], transform: ["translateY(24px)", "translateY(0px)"] }, { duration: 0.7, delay, ease });
      },
      { margin: "0px 0px -40px 0px" },
    );

    return () => {
      stop();
      animation?.stop();
      reset();
    };
  }, [delay, reduceMotion]);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
