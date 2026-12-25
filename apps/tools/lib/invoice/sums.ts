// The sums of an invoice (TOOL-10, TOOL-12). Money is whole cents, from the typed text to
// the paper; no number with a decimal point is ever counted with. The order is fixed: items,
// discount, tax on what is left, delivery, deposit, balance.
import { convert, type Currency, lineAmount, money, parseMajor } from "@corex/core/money";

/** The largest amount one document can show, in cents: 999,999,999.99. */
export const MOST = 99_999_999_999n;

export type SumsInput = {
  currency: Currency;
  items: { name: string; quantity: string; price: string }[];
  discount: { kind: "percent" | "amount"; value: string };
  tax: { rate: string };
  delivery: string;
  deposit: string;
  /** The same total in the other currency, at the person's own rate. */
  other: { on: boolean; rate: string };
};

/** What must be put right before the invoice is finished. `at` is the box, `item` its line. */
export type Trouble = {
  at:
    "name" | "quantity" | "price" | "discount" | "tax" | "delivery" | "deposit" | "rate" | "items";
  item?: number;
  why: "empty" | "not-a-number" | "too-much" | "zero";
};

export type Sums = {
  /** One for each item, also for an empty one (null). */
  amounts: (bigint | null)[];
  subtotal: bigint;
  discount: bigint;
  tax: bigint;
  delivery: bigint;
  total: bigint;
  deposit: bigint;
  /** Below zero when the deposit is larger than the total: money to give back. */
  balance: bigint;
  /** The total in the other currency. */
  other: { currency: Currency; amount: bigint } | null;
  troubles: Trouble[];
};

/**
 * Digits, with commas or spaces only where thousands have them. "12,50", "0,500" and "12 50"
 * could mean two amounts.
 */
const NUMBER = /^(?:[1-9]\d{0,2}(?:(?:,\d{3})+|(?: \d{3})+)|\d+)?(?:\.(\d*))?$/;

/** A typed number as plain digits, or null when it is not one. "" when nothing was typed. */
function plain(text: string, decimals: number): string | null {
  const typed = text.trim().replace(/\s/g, " ");
  if (!typed) return "";
  const found = NUMBER.exec(typed);
  if (!found || !/\d/.test(typed) || (found[1]?.length ?? 0) > decimals) return null;
  const [whole = "", part = ""] = typed.replace(/[, ]/g, "").split(".");
  const digits = whole.replace(/^0+(?=\d)/, "") || "0";
  return part ? `${digits}.${part}` : digits;
}

const SIGNS: Record<Currency, RegExp> = {
  USD: /^(?:US\$|\$|USD)/i,
  LRD: /^(?:LD\$|LRD|L\$|LD|\$)/i,
};

/** Typed money in cents: null when nothing was typed, "bad" when it cannot be read. */
export function readAmount(text: string, currency: Currency): bigint | null | "bad" | "too-much" {
  // The sign of the other currency is refused: L$500 must not become US$500.
  const digits = plain(text.trim().replace(SIGNS[currency], ""), 2);
  if (digits === null) return "bad";
  if (!digits) return null;
  const { amountMinor } = parseMajor(digits, currency);
  return amountMinor > MOST ? "too-much" : amountMinor;
}

/** A quantity, a percentage or a rate as plain digits. */
function readNumber(text: string, decimals: number, most: number) {
  const digits = plain(text, decimals);
  if (digits === null) return "bad" as const;
  const [whole = ""] = digits.split(".");
  // Counted by length first, so that a row of nines does not pass as a rounded number.
  if (whole.length > String(most).length || Number(digits) > most) return "too-much" as const;
  return digits;
}
const withoutPercent = (text: string) => text.trim().replace(/%$/, "");
const isZero = (digits: string) => /^[0.]*$/.test(digits);

export const otherCurrency = (currency: Currency): Currency => (currency === "USD" ? "LRD" : "USD");

/** An item that nobody has begun to fill in is left out of the document. */
export const isEmptyItem = (item: { name: string; price: string }) =>
  !item.name.trim() && !item.price.trim();

/**
 * Counts an invoice while the person types. What cannot be read counts as nothing and is
 * named in `troubles`; without troubles every number may go on the paper.
 */
export function sums(input: SumsInput): Sums {
  const { currency } = input;
  const troubles: Trouble[] = [];
  const cents = (text: string, at: Trouble["at"], item?: number): bigint | null => {
    const found = readAmount(text, currency);
    if (typeof found !== "string") return found;
    troubles.push({ at, item, why: found === "bad" ? "not-a-number" : "too-much" });
    return null;
  };
  const number = (
    text: string,
    decimals: number,
    most: number,
    at: Trouble["at"],
    item?: number,
  ) => {
    const found = readNumber(text, decimals, most);
    if (found !== "bad" && found !== "too-much") return found;
    troubles.push({ at, item, why: found === "bad" ? "not-a-number" : "too-much" });
    return null;
  };

  const amounts = input.items.map((item, i) => {
    if (isEmptyItem(item)) return null;
    if (!item.name.trim()) troubles.push({ at: "name", item: i, why: "empty" });
    const quantity = number(item.quantity, 3, 999_999, "quantity", i);
    if (quantity === "") troubles.push({ at: "quantity", item: i, why: "empty" });
    else if (quantity !== null && isZero(quantity))
      troubles.push({ at: "quantity", item: i, why: "zero" });
    const price = cents(item.price, "price", i);
    if (price === null && readAmount(item.price, currency) === null)
      troubles.push({ at: "price", item: i, why: "empty" });
    if (!quantity || price === null) return null;
    return lineAmount(quantity, money(price, currency)).amountMinor;
  });
  if (input.items.every(isEmptyItem)) troubles.push({ at: "items", why: "empty" });
  const subtotal = amounts.reduce<bigint>((sum, amount) => sum + (amount ?? 0n), 0n);

  let discount = 0n;
  if (input.discount.kind === "percent") {
    const rate = number(withoutPercent(input.discount.value), 3, 100, "discount");
    if (rate) discount = percent(rate, subtotal, currency);
  } else {
    discount = cents(input.discount.value, "discount") ?? 0n;
    if (discount > subtotal) {
      troubles.push({ at: "discount", why: "too-much" });
      discount = subtotal;
    }
  }

  const rate = number(withoutPercent(input.tax.rate), 3, 100, "tax");
  const tax = rate ? percent(rate, subtotal - discount, currency) : 0n;
  const delivery = cents(input.delivery, "delivery") ?? 0n;
  const total = subtotal - discount + tax + delivery;
  if (subtotal > MOST || total > MOST) troubles.push({ at: "items", why: "too-much" });
  const deposit = cents(input.deposit, "deposit") ?? 0n;

  let other: Sums["other"] = null;
  if (input.other.on) {
    const exchange = number(input.other.rate, 6, 999_999, "rate");
    if (exchange === "") troubles.push({ at: "rate", why: "empty" });
    else if (exchange && isZero(exchange)) troubles.push({ at: "rate", why: "zero" });
    else if (exchange) {
      const amount = exchangeTotal(total, currency, exchange);
      if (amount > MOST) troubles.push({ at: "rate", why: "too-much" });
      else other = { currency: otherCurrency(currency), amount };
    }
  }
  return {
    amounts,
    subtotal,
    discount,
    tax,
    delivery,
    total,
    deposit,
    balance: total - deposit,
    other,
    troubles,
  };
}

/** A percentage, rounded to the cent like a line of the invoice. */
function percent(rate: string, of: bigint, currency: Currency): bigint {
  const [whole = "0", part = ""] = rate.split(".");
  // 7.5 percent is 0.075 of it: the point moves two places.
  const digits = whole.padStart(3, "0");
  return lineAmount(`${digits.slice(0, -2)}.${digits.slice(-2)}${part}`, money(of, currency))
    .amountMinor;
}

/**
 * People in Liberia say the rate one way only: so many Liberian dollars for one US dollar.
 * From LRD to USD the total is divided by it.
 */
function exchangeTotal(total: bigint, currency: Currency, rate: string): bigint {
  if (currency === "USD") return convert(money(total, "USD"), rate, "LRD").amountMinor;
  const [whole = "0", part = ""] = rate.split(".");
  const units = BigInt(whole + part);
  const top = total * 10n ** BigInt(part.length);
  return (top * 2n + units) / (units * 2n);
}

/** "1,234.50", for a table whose currency stands in its totals. */
export function digitsOf(cents: bigint): string {
  const positive = cents < 0n ? -cents : cents;
  const whole = (positive / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${cents < 0n ? "\u2212" : ""}${whole}.${(positive % 100n).toString().padStart(2, "0")}`;
}

/** Cents as a person would type them, to fill a box: "397.10". */
export const typedAmount = (cents: bigint): string => digitsOf(cents).replaceAll(",", "");
