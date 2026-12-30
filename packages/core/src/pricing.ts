// What the lines of a quote or invoice come to, while somebody types. The database works it out
// again and has the last word: price_lines() and credit_invoice() in
// packages/db/finance/migrations/0006_selling.sql, credit_bill() in 0007_buying.sql. packages/db/test/finance-pricing.db.test.ts
// runs both against each other (FIN-16).
import { divideRounded, splitAmount } from "./money-any";

export type TaxRate = { id: string; name: string; percent: string };
export type PriceLine = {
  /** Up to four decimals, with a point: "2.5". */
  quantity: string;
  /** In the smallest unit. */
  price: number;
  /** Up to two decimals: "10". */
  discount?: string;
  tax?: TaxRate | null;
  /** On a bill: the tax as the supplier wrote it, in the smallest unit, instead of worked out. */
  taxGiven?: number | null;
};
export type Rounding = "invoice" | "line";
export type Priced = {
  lines: { /** As the document shows it. */ shown: number; tax: number }[];
  /** What each tax comes to, in the order the lines name them. */
  taxes: { name: string; percent: string; on: number; tax: number }[];
  /** Without tax. */
  net: number;
  tax: number;
  total: number;
};

/** "2.5" as 25000 for four decimals. */
function scaled(text: string, decimals: number): bigint {
  const [whole = "0", part = ""] = text.split(".");
  return BigInt((whole || "0") + part.slice(0, decimals).padEnd(decimals, "0"));
}

/** What a line comes to: quantity times price, less the discount, rounded once. */
export function lineAmount({ quantity, price, discount }: PriceLine): bigint {
  const left = 10_000n - scaled(discount || "0", 2);
  return divideRounded(scaled(quantity, 4) * BigInt(price) * left, 100_000_000n);
}

/** The tax on an amount, or the tax inside it. */
export function taxOf(amount: bigint, percent: string, included: boolean): bigint {
  const rate = scaled(percent, 4);
  return divideRounded(amount * rate, 1_000_000n + (included ? rate : 0n));
}

export function priceLines(lines: PriceLine[], included: boolean, rounding: Rounding): Priced {
  const shown = lines.map(lineAmount);
  const taxes = lines.map(() => 0n);
  const groups = new Map<string, { tax: TaxRate; at: number[] }>();
  lines.forEach(({ tax }, i) => {
    if (!tax) return;
    const group = groups.get(tax.id) ?? { tax, at: [] };
    group.at.push(i);
    groups.set(tax.id, group);
  });
  for (const { tax, at: all } of groups.values()) {
    const at = all.filter((i) => {
      const given = lines[i]?.taxGiven;
      if (given === null || given === undefined) return true;
      taxes[i] = BigInt(given);
      return false;
    });
    const amounts = at.map((i) => shown[i] ?? 0n);
    const parts =
      rounding === "line"
        ? amounts.map((amount) => taxOf(amount, tax.percent, included))
        : splitAmount(
            taxOf(
              amounts.reduce((sum, a) => sum + a, 0n),
              tax.percent,
              included,
            ),
            amounts,
          );
    at.forEach((i, n) => (taxes[i] = parts[n] ?? 0n));
  }
  const add = (list: bigint[]) => list.reduce((sum, v) => sum + v, 0n);
  const [all, tax] = [add(shown), add(taxes)];
  return {
    lines: shown.map((s, i) => ({ shown: Number(s), tax: Number(taxes[i] ?? 0n) })),
    taxes: [...groups.values()].map(({ tax: t, at }) => {
      const mine = add(at.map((i) => taxes[i] ?? 0n));
      const on = add(at.map((i) => shown[i] ?? 0n)) - (included ? mine : 0n);
      return { name: t.name, percent: t.percent, on: Number(on), tax: Number(mine) };
    }),
    net: Number(included ? all - tax : all),
    tax: Number(tax),
    total: Number(included ? all : all + tax),
  };
}

export type CreditLine = {
  quantity: string;
  /** As the invoice shows it, and what is left of that after earlier credit notes. */
  shown: number;
  left: number;
  tax: number;
  taxLeft: number;
  /** How many came back before; null when one of them was an amount. */
  back: string | null;
};

/** What crediting a part of a line comes to, or null when there is not so much left. */
export function creditPart(
  line: CreditLine,
  part: { quantity: string } | { amount: number },
  included: boolean,
): { shown: number; tax: number; total: number } | null {
  let shown: bigint;
  if ("quantity" in part) {
    const [back, before, all] = [part.quantity, line.back ?? "", line.quantity].map((q) =>
      q === "" ? null : scaled(q, 4),
    );
    if (!back || !all) return null;
    shown =
      before !== null && before !== undefined && back + before === all
        ? BigInt(line.left)
        : divideRounded(BigInt(line.shown) * back, all);
  } else shown = BigInt(part.amount);
  if (shown <= 0n || shown > BigInt(line.left)) return null;
  const most = BigInt(line.taxLeft);
  const share = divideRounded(BigInt(line.tax) * shown, BigInt(line.shown));
  const tax = shown === BigInt(line.left) || share > most ? most : share;
  return {
    shown: Number(shown),
    tax: Number(tax),
    total: Number(included ? shown : shown + tax),
  };
}
