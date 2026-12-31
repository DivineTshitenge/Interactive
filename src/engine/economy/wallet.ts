import type { Currency, Price, Wallet } from "./types";

export const CURRENCIES: readonly Currency[] = ["coins", "diamonds"];

export const EMPTY_WALLET: Wallet = { coins: 0, diamonds: 0 };

/**
 * Vérification d'affichage uniquement.
 * Tout débit réel devra être validé côté serveur.
 */
export function canAfford(wallet: Wallet, price: Price): boolean {
  return Number.isInteger(price.amount) && price.amount >= 0 && wallet[price.currency] >= price.amount;
}
