import type { Metadata } from "next";
import { BalanceCard, currencyTheme, OfferSlots } from "@/components/shop/currency";
import { Notice } from "@/components/ui/notice";
import { PageHeader, Section } from "@/components/ui/section";
import { currencyLabels } from "@/config/labels";
import { repositories } from "@/data";
import { CURRENCIES } from "@/engine/economy/wallet";

export const metadata: Metadata = { title: "Boutique" };

export default async function ShopPage() {
  const wallet = await repositories.player.getWallet();
  return (
    <div className="container-page">
      <PageHeader eyebrow="Pièces & diamants" title="Boutique" />
      <Notice className="mb-6">La boutique n&apos;est pas encore ouverte. Aucun achat ni paiement n&apos;est possible pour le moment.</Notice>
      <div className="grid grid-cols-2 gap-3 md:gap-5">
        {CURRENCIES.map((currency) => (
          <BalanceCard key={currency} currency={currency} balance={wallet?.[currency] ?? null} />
        ))}
      </div>
      {CURRENCIES.map((currency) => (
        <Section key={currency} title={currencyLabels[currency]} description={currencyTheme[currency].description}>
          <OfferSlots currency={currency} />
        </Section>
      ))}
    </div>
  );
}
