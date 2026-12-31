import type { Id, IsoDate } from "@/domain/common";

export type Currency = "coins" | "diamonds";

export interface Price {
  currency: Currency;
  amount: number;
}

export type Wallet = Record<Currency, number>;

export type TransactionReason =
  | "chapter_reward"
  | "premium_choice"
  | "wardrobe_item"
  | "purchase"
  | "adjustment";

/**
 * Entrée immuable du journal des transactions.
 * Le solde fait foi côté serveur uniquement : le client ne l'écrit jamais.
 */
export interface WalletTransaction {
  id: Id;
  playerId: Id;
  currency: Currency;
  /** Positif pour un crédit, négatif pour un débit. */
  delta: number;
  reason: TransactionReason;
  referenceId: Id | null;
  /** Empêche qu'une même opération soit comptée deux fois. */
  idempotencyKey: string;
  createdAt: IsoDate;
}
