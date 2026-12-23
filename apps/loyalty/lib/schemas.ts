// Rules shared by the server actions and the forms that also work offline.
import { type Currency, MoneyError, parseMajor } from "@corex/core/money";
import { phoneE164 } from "@corex/core/phone";
import { isoDate, requiredText, uuid } from "@corex/product/fields";
import { z } from "zod";
import { guestCode } from "./codes";

export const checkbox = z
  .string()
  .optional()
  .transform((v) => v === "on" || v === "true");

export const phoneField = z.string({ error: "Enter a phone number" }).transform((v, ctx) => {
  const phone = phoneE164(v);
  if (phone) return phone;
  ctx.addIssue({ code: "custom", message: "Enter a phone number, for example 0770 001 234" });
  return z.NEVER;
});

export const birthdayMonth = z
  .string()
  .optional()
  .transform((v) => {
    const month = Number(v);
    return Number.isInteger(month) && month >= 1 && month <= 12 ? month : null;
  });

/** A guest joining, or being added or changed by staff. */
export const personSchema = z.object({
  name: requiredText("a name", 80),
  phone: phoneField,
  birthday_month: birthdayMonth,
  consent: checkbox,
});

const LIMIT_MINOR = 100_000_000n;

/** A typed amount ("18", "18.50", "1,250") as whole cents; zero only when `zero` allows it. */
export function amountField(message: string, { zero = false } = {}) {
  return z.string({ error: message }).transform((v, ctx) => {
    try {
      const { amountMinor } = parseMajor(v, "USD");
      if (amountMinor > (zero ? -1n : 0n) && amountMinor <= LIMIT_MINOR) return Number(amountMinor);
    } catch (error) {
      if (!(error instanceof MoneyError)) throw error;
    }
    ctx.addIssue({ code: "custom", message });
    return z.NEVER;
  });
}

const billField = amountField("Enter the amount, for example 18.50", { zero: true });

export const visitSchema = z.object({
  id: uuid(),
  guest_id: uuid("a guest"),
  bill: billField,
  reward_id: z
    .union([z.uuid(), z.literal("")])
    .optional()
    .transform((v) => v || null),
});

/** Without a connection only the code and the bill are known; rewards wait (docs/offline.md). */
export const offlineVisitSchema = z.object({
  id: uuid(),
  code: z.string({ error: "Enter the guest's code" }).transform((v, ctx) => {
    const code = guestCode(v);
    if (code) return code;
    ctx.addIssue({ code: "custom", message: "Enter the code on the guest's phone, like MK-7K24" });
    return z.NEVER;
  }),
  bill: billField,
  date: isoDate("the date"),
});

/** What an amount input shows for a stored amount: 1850 becomes "18.50". */
export function amountInput(minor: number | null | undefined): string {
  return minor === null || minor === undefined ? "" : (minor / 100).toFixed(2);
}

export const CURRENCY_NAME: Record<Currency, string> = { USD: "USD", LRD: "LRD" };
