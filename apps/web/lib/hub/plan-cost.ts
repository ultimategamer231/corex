import type { PriceRow } from "@/content/pricing";

// What Managed and Handover cost over the years, in whole US cents.

export type Billing = "year" | "month";

export type HandoverCosts = {
  /** The client's own server, domain and backups, a year. */
  hostingCents: number;
  /** Support and updates after the warranty, a year. */
  supportCents: number;
};

export type YearCost = {
  year: number;
  managed: number;
  handover: number;
  /** Handover minus Managed: above zero, Managed costs less. */
  difference: number;
};

export const planYears = { min: 1, max: 7, start: 3 } as const;

/** The most a visitor can type for a yearly cost, in dollars. */
export const ownCostLimit = 1_000_000;

type Prices = Pick<PriceRow, "managedFirstYear" | "managedRenewal" | "handover" | "monthly">;

/** Managed after so many years, in dollars. Paid by the month there is a setup, no renewal. */
function managedTotal(price: Prices, year: number, billing: Billing): number {
  if (billing === "month" && price.monthly)
    return price.monthly.setup + price.monthly.price * 12 * year;
  return price.managedFirstYear + price.managedRenewal * (year - 1);
}

/** The total paid by the end of each year, for both plans. */
export function planCost(
  price: Prices,
  costs: HandoverCosts,
  years: number,
  billing: Billing = "year",
): YearCost[] {
  return Array.from({ length: years }, (_, i) => {
    const year = i + 1;
    const managed = managedTotal(price, year, billing) * 100;
    const handover = price.handover * 100 + (costs.hostingCents + costs.supportCents) * year;
    return { year, managed, handover, difference: handover - managed };
  });
}
