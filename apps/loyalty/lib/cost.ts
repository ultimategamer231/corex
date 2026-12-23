// What a full card costs the business, for the stamp card editor.
import { discountOn, type Step } from "./card";

export type CardCost = {
  full: bigint;
  /** One line per discount, in visit order; free items have no known price. */
  off: { visit_no: number; minor: bigint }[];
  received: bigint;
  /** Of what the guest orders, in whole percent. */
  percent: number;
};

export function cardCost(billMinor: bigint, size: number, steps: Step[]): CardCost {
  const full = billMinor * BigInt(size);
  const off = steps
    .filter((s) => s.kind !== "item" && s.visit_no <= size)
    .map((s) => ({ visit_no: s.visit_no, minor: discountOn(s, billMinor) }));
  const received = off.reduce((left, o) => left - o.minor, full);
  const percent = full > 0n ? Math.round((Number(full - received) / Number(full)) * 100) : 0;
  return { full, off, received, percent };
}
