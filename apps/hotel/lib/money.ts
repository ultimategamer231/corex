// Words and small sums of bills, the same on every page. The rules are in the database.
import { formatMoney, type Currency } from "@corex/core/money";

export const METHODS = {
  cash: "Cash",
  mobile_money: "Mobile money",
  bank: "Bank",
} as const;
export type Method = keyof typeof METHODS;
export const methodName = (m: string) => METHODS[m as Method] ?? m;

export const CURRENCY_NAMES = { USD: "US dollars", LRD: "Liberian dollars" } as const;

/** "Left to pay" or "To give back", with the amount never below zero. */
export function balanceWords(balance: number): { label: string; amount: number } {
  return balance < 0
    ? { label: "To give back", amount: -balance }
    : { label: "Left to pay", amount: balance };
}

/** What an amount counts for in the other currency; the database does the same sum. */
export function countsFor(
  minor: number,
  from: Currency,
  to: Currency,
  rate: number | null,
): number | null {
  if (from === to) return minor;
  if (!rate) return null;
  return Math.round(from === "LRD" ? minor / rate : minor * rate);
}

/** "L$190 for US$1". */
export const rateWords = (rate: number) =>
  `${formatMoney({ amountMinor: BigInt(Math.round(rate * 100)), currency: "LRD" }).replace(/\.00$/, "")} for US$1`;

/** A typed amount in cents, or null while it is not one yet. */
export function typedMinor(text: string): number | null {
  const clean = text.replace(/[\s,]/g, "");
  return /^\d{1,9}(\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : null;
}

export const REQUEST_KINDS = {
  refund: "Refund",
  discount: "Discount",
  cancel_line: "Take off the bill",
} as const;
export const requestKind = (k: string) => REQUEST_KINDS[k as keyof typeof REQUEST_KINDS] ?? k;

/** The lists on the Bills page. */
export const BILLS = {
  here: "Guests here now",
  open: "Left without paying",
  back: "Money to give back",
  all: "All",
} as const;
export type BillsShow = keyof typeof BILLS;
export const isBillsShow = (v: string | undefined): v is BillsShow => v !== undefined && v in BILLS;
