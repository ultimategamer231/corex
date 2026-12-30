import type { TaxRate } from "@corex/core/pricing";

export type Tax = {
  id: string;
  name: string;
  active: boolean;
  /** The newest first. */
  rates: { percent: string; from: string }[];
};

/** The rate of a tax on a day (FIN-17). */
export function rateOn(tax: Tax | undefined, day: string): TaxRate | null {
  const rate = tax?.rates.find((r) => r.from <= day);
  return tax && rate ? { id: tax.id, name: tax.name, percent: rate.percent } : null;
}
