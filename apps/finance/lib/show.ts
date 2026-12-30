// Amounts, numbers and days, written the way of the business's country (FIN-93). A day here is
// a calendar day (YYYY-MM-DD) and never moves with a time zone.
import { amountText, formatAmount, type NumberStyle } from "@corex/core/money-any";

type Digits = number | string | bigint | null | undefined;

/** Thousands and decimals as people in this country write them: 1,250.50 or 1.250,50. */
export function numberStyle(country: string): NumberStyle {
  const parts = new Intl.NumberFormat(new Intl.Locale(`und-${country}`).maximize(), {
    numberingSystem: "latn",
  }).formatToParts(1_234_567.5);
  const part = (type: string) => parts.find((p) => p.type === type)?.value;
  return { thousands: part("group") ?? ",", decimal: part("decimal") ?? "." };
}

export type Show = ReturnType<typeof showFor>;

export function showFor(country: string) {
  const style = numberStyle(country);
  // Day, month and year in this order everywhere but in the United States; the month is a
  // word, so nobody reads 4 October as 10 April.
  const locale = country === "US" ? "en-US" : "en-GB";
  const format = (options: Intl.DateTimeFormatOptions) => {
    const formatter = new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" });
    // The lists of British English say "Sept" and put a comma after the weekday.
    const tidy = (text: string) =>
      locale === "en-GB" ? text.replace(",", "").replace(/\bSept\b/, "Sep") : text;
    return (day: string) => tidy(formatter.format(new Date(`${day.slice(0, 10)}T00:00:00Z`)));
  };
  const money = (minor: Digits, currency: string) =>
    formatAmount(BigInt(minor ?? 0), currency, style);
  return {
    country,
    /** "US$1,250.50" */
    money,
    /** "US$1,250.50, L$900.00": what is open in each currency. */
    sums(list: readonly { currency: string | null; open_minor: Digits }[]) {
      const by = new Map<string, bigint>();
      for (const { currency, open_minor } of list)
        if (currency) by.set(currency, (by.get(currency) ?? 0n) + BigInt(open_minor ?? 0));
      return [...by].map(([currency, minor]) => money(minor, currency)).join(", ");
    },
    /** "1,250.50", where the currency is said elsewhere. */
    amount: (minor: Digits, currency: string) => amountText(BigInt(minor ?? 0), currency, style),
    /** "1,204" */
    count: (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, style.thousands),
    /** "7.5" for 7.5000, for quantities and percentages. */
    figure: (n: number | string) => String(Number(n)).replace(".", style.decimal),
    /** "24 Oct 2026" */
    day: format({ day: "numeric", month: "short", year: "numeric" }),
    /** "24 Oct" */
    shortDay: format({ day: "numeric", month: "short" }),
    /** "Thursday 24 October 2026" */
    longDay: format({ weekday: "long", day: "numeric", month: "long", year: "numeric" }),
    /** "October 2026" */
    month: format({ month: "long", year: "numeric" }),
    /** "October" */
    monthName: format({ month: "long" }),
    /** "Oct" */
    shortMonth: format({ month: "short" }),
  };
}

/** "$215k" on a chart: few digits, for reading a height, never for a sum. */
export function roughly(minor: number, decimals: number, style: NumberStyle): string {
  const major = Math.abs(minor) / 10 ** decimals;
  const [value, unit] =
    major >= 999_950 ? [major / 1_000_000, "m"] : major >= 1000 ? [major / 1000, "k"] : [major, ""];
  const digits = String(value >= 100 ? Math.round(value) : Math.round(value * 10) / 10);
  return `${minor < 0 ? "-" : ""}${digits.replace(".", style.decimal)}${unit}`;
}
