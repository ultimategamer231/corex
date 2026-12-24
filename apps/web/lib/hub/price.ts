const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** "Free", "$9" or "$9.50" from whole cents. */
export function priceLabel(cents: number): string {
  if (cents === 0) return "Free";
  return dollars.format(cents / 100).replace(/\.00$/, "");
}
