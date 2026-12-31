// Tax kept back from a supplier: the same sum as kept_part() in the database, so a form shows
// what the supplier gets before anything is saved (FIN-99). Used in the browser too.
import type { KeptTax } from "./kept";

/** Half away from zero, like divide_rounded(). */
const divide = (a: bigint, b: bigint) => (2n * a + b) / (2n * b);

export type KeptRule = Pick<KeptTax, "id" | "name" | "percent" | "counts_on">;

/** What stays back when `minor` of a bill is settled, and what it was counted on. */
export function keptPart(
  rule: Pick<KeptRule, "percent" | "counts_on">,
  bill: { total: number; tax: number },
  minor: number,
): { on: number; tax: number } {
  const whole = BigInt(minor);
  const on =
    rule.counts_on === "all" || bill.total === 0
      ? whole
      : divide(whole * BigInt(bill.total - bill.tax), BigInt(bill.total));
  // The percent has four digits after the point.
  const tax = divide(on * BigInt(Math.round(Number(rule.percent) * 10_000)), 1_000_000n);
  return { on: Number(on), tax: Number(tax) };
}
