// The restaurant: a bill for a table, the same rules online and without internet.
import type { Currency } from "@corex/core/money";
import { amountField, optionalText } from "@corex/product/fields";
import { z } from "zod";
import { countsFor, CURRENCY_NAMES, METHODS } from "./money";
import { checkbox, keyOf } from "./schemas";

export type MenuItem = {
  id: string;
  part: string;
  name: string;
  price_minor: number;
  sold_out: boolean;
};
/** A room that may sign: its number and the last name of who is in it (HOT-10). */
export type SigningRoom = { stay: string; room: string; last_name: string };
export type OrderLine = { id: string; name: string; price_minor: number; count: number };

/** The parts of the menu, in the order of their first line. */
export const menuParts = (menu: readonly Pick<MenuItem, "part">[]) => [
  ...new Set(menu.map((m) => m.part)),
];

export const totalOf = (lines: readonly { price_minor: number; count: number }[]) =>
  lines.reduce((sum, l) => sum + l.price_minor * l.count, 0);

/** What to ask for: in Liberian dollars rounded up to a note, because nobody has 90 cents. */
export function toAsk(
  minor: number,
  from: Currency,
  paid: Currency,
  rate: number | null,
): number | null {
  const amount = countsFor(minor, from, paid, rate);
  return amount === null || from === paid || paid === "USD"
    ? amount
    : Math.ceil(amount / 500) * 500;
}

export const HOW = { pay: "Pay now", room: "On a room", open: "Later" } as const;
export type How = keyof typeof HOW;

const linesField = z
  .string()
  .transform((text, ctx): unknown => {
    try {
      return JSON.parse(text);
    } catch {
      ctx.addIssue({ code: "custom", message: "This bill cannot be read. Load the page again." });
      return z.NEVER;
    }
  })
  .pipe(
    z
      .array(
        z.object({
          id: z.uuid(),
          item: z.uuid(),
          count: z.number().int().min(1).max(99),
          told: z.number().int().min(0),
        }),
      )
      .max(100),
  );

const emptyAsNull = z
  .string()
  .optional()
  .transform((v) => v?.trim() || null);

export const orderSchema = z
  .object({
    id: z.uuid(),
    /** There is something on it from before. */
    started: checkbox,
    place: z
      .string({ error: "Enter the table" })
      .trim()
      .min(1, "Enter the table")
      .max(40, "Use at most 40 characters"),
    items: linesField,
    how: z.enum(keyOf(HOW)),
    stay: emptyAsNull.pipe(z.uuid().nullable()),
    payment: z.uuid(),
    method: z.enum(keyOf(METHODS)).default("cash"),
    currency: z.enum(keyOf(CURRENCY_NAMES)).default("USD"),
    amount: emptyAsNull.pipe(z.union([z.null(), amountField("Enter the amount, for example 45")])),
    reference: optionalText,
    seen: checkbox,
  })
  .refine((d) => d.how !== "room" || d.stay, { path: ["stay"], message: "Choose the room" })
  .refine((d) => d.how !== "pay" || d.amount, { path: ["amount"], message: "Enter the amount" })
  .refine((d) => d.how !== "pay" || d.method === "cash" || d.reference, {
    path: ["reference"],
    message: "Enter the number in the money message",
  });
export type OrderInput = z.infer<typeof orderSchema>;
