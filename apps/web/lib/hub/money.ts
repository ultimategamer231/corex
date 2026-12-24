export type Currency = "USD" | "LRD";

const amounts = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/** "$1,250.00" or "L$1,250.00" from whole cents. */
export function formatCents(cents: number, currency: Currency = "USD"): string {
  return `${currency === "LRD" ? "L$" : "$"}${amounts.format(cents / 100)}`;
}

/** "$1,250", and "$1,250.50" when there are cents. */
export function formatShort(cents: number, currency: Currency = "USD"): string {
  return cents % 100 === 0
    ? `${currency === "LRD" ? "L$" : "$"}${whole.format(cents / 100)}`
    : formatCents(cents, currency);
}
