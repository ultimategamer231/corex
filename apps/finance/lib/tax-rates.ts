import type { TaxRate } from "@corex/core/pricing";
import { words } from "@/words";
import type { Show } from "./show";

export type Tax = {
  id: string;
  name: string;
  active: boolean;
  /** How much of it may be claimed back when the business pays it, in percent. */
  claim: string;
  /** The newest first. */
  rates: { percent: string; from: string; name?: string | null; source?: string | null }[];
};

/** The rate of a tax on a day (FIN-17). */
export function rateOn(tax: Tax | undefined, day: string): TaxRate | null {
  const known = tax?.rates.filter((r) => r.from <= day) ?? [];
  const [rate] = known;
  // A new percentage can bring a new name, which stays until the next one: GST becomes VAT.
  const name = known.find((r) => r.name)?.name ?? tax?.name;
  return tax && rate && name ? { id: tax.id, name, percent: rate.percent } : null;
}

/** Name and percentage, the way it is called and counted on a day. */
export function taxName(tax: Tax, day: string, show: Pick<Show, "figure">): string {
  const rate = rateOn(tax, day);
  return words.selling.taxOf(rate?.name ?? tax.name, show.figure(rate?.percent ?? 0));
}
