// The exchange rate of a form. A rate is asked the way people say it, "How many LRD for
// 1 USD?", and the form tells the database whether to multiply or to divide by it.
import { z } from "zod";

/** Currencies a rate is usually quoted for one unit of, the strongest habit first. */
const QUOTED = ["GBP", "EUR", "USD"];

/** How to ask for the rate between the main currency and another one. */
export function rateQuestion(main: string, other: string): { label: string; divides: boolean } {
  const rank = (code: string) => {
    const at = QUOTED.indexOf(code);
    return at === -1 ? QUOTED.length : at;
  };
  // Amounts in the other currency are divided by "how many of it for 1 of the main one".
  const divides = rank(main) < rank(other);
  return divides
    ? { label: `How many ${other} for 1 ${main}?`, divides }
    : { label: `How many ${main} for 1 ${other}?`, divides };
}

/** Form field: an optional exchange rate. */
export const rateText = z
  .string()
  .optional()
  .transform((v) => v?.trim().replace(/,/g, "") || null)
  .refine((v) => v === null || (/^\d{1,9}(\.\d{1,10})?$/.test(v) && Number(v) > 0), {
    message: "Enter a rate like 190 or 0.0053",
  });

/**
 * Form field: whether amounts are divided by the rate. Entries that waited on a device
 * since before this field existed do not have it; their rate multiplies.
 */
export const rateDivides = z
  .string()
  .optional()
  .transform((v) => v === "true");

export type RateInput = { fx_rate: string | null; fx_divides: boolean };

/** The rate for a database function; nothing when the saved rate of that day is used. */
export function rateArgs(d: RateInput): { p_rate?: number; p_rate_divides?: boolean } {
  return d.fx_rate ? { p_rate: Number(d.fx_rate), p_rate_divides: d.fx_divides } : {};
}

/** The latest rate of a currency against the main one, as it is in the settings. */
export type KnownRate = { currency: string; rate: number; divides: boolean };

/** Form field: "ask" while a rate far from the latest one is not confirmed. */
export const RATE_CHECK = "rate_check";

/** The latest rate in the direction a form asks for it, with six figures that count. */
export function rateFrom(known: KnownRate | undefined, divides: boolean): number | null {
  if (!known || !(known.rate > 0)) return null;
  const rate = known.divides === divides ? known.rate : 1 / known.rate;
  return Number(rate.toPrecision(6));
}

/** Whether a typed rate is more than a fifth away from the latest one. */
export function isFar(typed: string, latest: number): boolean {
  const rate = Number(typed.trim().replace(/,/g, ""));
  if (!Number.isFinite(rate) || rate <= 0) return false;
  return Math.max(rate / latest, latest / rate) > 1.2;
}
