import { AssetImage } from "@/components/ui/asset-image";
import { ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Reveal } from "@/components/ui/motion";
import { Eyebrow } from "@/components/ui/section";
import { routes } from "@/config/site";

export function Hero() {
  return (
    <section className="relative isolate flex min-h-[34rem] items-end overflow-hidden md:min-h-[38rem] md:items-center">
      <div className="absolute inset-0 -z-10">
        <AssetImage asset="brand/hero.svg" eager className="object-[62%_center]" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/70 to-transparent md:via-transparent" />
        <div className="absolute inset-0 hidden bg-gradient-to-r from-ink-950/90 via-ink-950/20 to-transparent md:block" />
      </div>
      <div className="container-page pt-56 pb-10 md:py-24">
        <Reveal className="max-w-xl">
          <Eyebrow>Fictions interactives · RD Congo</Eyebrow>
          <h1 className="mt-5 font-display text-5xl leading-[1.02] font-medium tracking-tight text-balance md:text-7xl">
            Kinshasa a mille histoires. <em className="text-gradient pr-1">Écrivez la vôtre.</em>
          </h1>
          <p className="mt-5 max-w-md text-base leading-relaxed text-cream-100/85 md:text-lg">
            Incarnez des personnages, faites vos choix et changez le cours de récits nés au cœur du Congo.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href={routes.stories}>
              Explorer les histoires <Icon name="arrowRight" className="size-4" />
            </ButtonLink>
            <ButtonLink href={routes.wardrobe} variant="secondary">
              Voir le dressing
            </ButtonLink>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
