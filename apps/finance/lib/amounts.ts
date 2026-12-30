// Amounts the way people type them in their own country, in any currency.
import { MoneyError } from "@corex/core/money";
import { currencyInfo, parseAmount } from "@corex/core/money-any";
import { z } from "zod";
import { words } from "@/words";
import { numberStyle } from "./show";

/** Digits with signs between them. What they mean depends on the country: see minorOf(). */
const TYPED = /^\d[\d.,\s'’]{0,24}$/;

/** Form field: an amount, kept as typed until its currency is known. */
export const typedAmount = z
  .string({ error: words.money.errors.amount })
  .trim()
  .regex(TYPED, words.money.errors.amount)
  .refine((v) => /[1-9]/.test(v), words.money.errors.amount);

/** The typed amount in the smallest unit; null when it is not an amount in this currency. */
export function minorOf(typed: string, currency: string, country: string): number | null {
  try {
    const minor = Number(parseAmount(typed.trim(), currency, numberStyle(country)));
    return minor > 0 ? minor : null;
  } catch (error) {
    if (error instanceof MoneyError) return null;
    throw error;
  }
}

/** The same for a price, which can be nothing. */
export const priceOf = (typed: string, currency: string, country: string): number | null =>
  /^0+([.,]0*)?$/.test(typed.trim()) ? 0 : minorOf(typed, currency, country);

/** A quantity or percentage as typed ("1.250,5"), with a point: "1250.5". Null when it is none. */
export function decimalOf(typed: string, country: string, places: number): string | null {
  const { thousands, decimal } = numberStyle(country);
  let text = typed.trim().replace(/[\s'’]/g, "");
  const grouped = new RegExp(`^\\d{1,3}(\\${thousands}\\d{3})+(\\${decimal}\\d+)?$`);
  if (/[.,]/.test(thousands) && grouped.test(text)) text = text.replaceAll(thousands, "");
  text = text.replace(",", ".");
  return new RegExp(`^\\d{1,9}(\\.\\d{1,${places}})?$`).test(text) ? text : null;
}

/** An amount for an input: "1250.5" is shown as "1250.50" the way the country writes it. */
export function forInput(minor: number, currency: string, country: string): string {
  const { decimals } = currencyInfo(currency);
  const digits = String(minor).padStart(decimals + 1, "0");
  if (decimals === 0) return digits;
  return `${digits.slice(0, -decimals)}${numberStyle(country).decimal}${digits.slice(-decimals)}`;
}
