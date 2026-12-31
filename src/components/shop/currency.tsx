import { Badge } from "@/components/ui/badge";
import { Icon, type IconName } from "@/components/ui/icon";
import { currencyLabels } from "@/config/labels";
import type { Currency } from "@/engine/economy/types";

export const currencyTheme: Record<Currency, { icon: IconName; text: string; glow: string; description: string }> = {
  coins: {
    icon: "coin",
    text: "text-gold-300",
    glow: "from-gold-400/25",
    description: "La monnaie du quotidien, gagnée en avançant dans les histoires.",
  },
  diamonds: {
    icon: "diamond",
    text: "text-lagoon-300",
    glow: "from-lagoon-400/25",
    description: "La monnaie rare, réservée aux choix exclusifs et aux tenues d'exception.",
  },
};

export function BalanceCard({ currency, balance }: { currency: Currency; balance: number | null }) {
  const theme = currencyTheme[currency];
  return (
    <div className={`relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br ${theme.glow} to-ink-900 p-5 md:p-7`}>
      <Icon name={theme.icon} className={`absolute -right-6 -bottom-6 size-36 opacity-10 ${theme.text}`} />
      <p className={`flex items-center gap-2 text-sm font-bold ${theme.text}`}>
        <Icon name={theme.icon} /> {currencyLabels[currency]}
      </p>
      <p className="mt-4 font-display text-4xl md:text-5xl" aria-hidden={balance === null}>
        {balance === null ? "—" : balance.toLocaleString("fr-FR")}
      </p>
      <p className="mt-1 text-xs text-cream-400">{balance === null ? "Aucun portefeuille actif" : "Solde disponible"}</p>
    </div>
  );
}

/** Emplacements réservés aux futures offres. Aucun prix ni achat n'est simulé. */
export function OfferSlots({ currency, count = 3 }: { currency: Currency; count?: number }) {
  const theme = currencyTheme[currency];
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="flex items-center gap-4 rounded-2xl border border-dashed border-white/15 bg-ink-900/60 p-4 sm:flex-col sm:py-8 sm:text-center">
          <span className={`grid size-12 place-items-center rounded-2xl bg-ink-800 ${theme.text}`}>
            <Icon name={theme.icon} className="size-6" />
          </span>
          <span className="flex-1 text-sm text-cream-400 sm:flex-none">Offre à définir</span>
          <Badge tone="soon">Bientôt</Badge>
        </li>
      ))}
    </ul>
  );
}
