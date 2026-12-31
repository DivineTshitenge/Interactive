import { ButtonLink } from "@/components/ui/button";
import { routes } from "@/config/site";

export default function NotFound() {
  return (
    <main className="kuba-pattern grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <p className="text-gradient font-display text-8xl">404</p>
        <h1 className="mt-4 font-display text-3xl">Cette page s&apos;est perdue dans Kin</h1>
        <p className="mt-3 text-cream-300">L&apos;histoire ou la page que vous cherchez n&apos;existe pas.</p>
        <ButtonLink href={routes.home} className="mt-8">Retour à l&apos;accueil</ButtonLink>
      </div>
    </main>
  );
}
