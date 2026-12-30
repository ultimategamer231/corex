// What the forms of selling send, checked before the database sees it. The amounts stay as
// typed until the currency is known: lib/amounts.ts.
import { optionalText } from "@corex/product/fields";
import type { Json } from "@corex/db/types/finance";
import { z } from "zod";
import { words } from "@/words";
import { decimalOf, priceOf, typedAmount } from "./amounts";
import { rateDivides, rateText } from "./rates";

const E = words.selling.errors;
export const PAY_METHODS = ["cash", "mobile_money", "bank", "other"] as const;
const day = (message = E.date) => z.iso.date({ error: message });
const json = <T>(schema: z.ZodType<T>, message: string) =>
  z.string({ error: message }).transform((text, ctx) => {
    try {
      const read = schema.safeParse(JSON.parse(text));
      if (read.success) return read.data;
    } catch {
      // Not JSON: the same answer as for a wrong list.
    }
    ctx.addIssue({ code: "custom", message });
    return z.NEVER;
  });

const typed = z.string().max(40);
const lineSchema = z.object({
  item: z.uuid().nullable(),
  description: z.string().trim().max(500),
  quantity: typed,
  price: typed,
  discount: typed,
  tax: z.uuid().nullable(),
  account: z.uuid().nullable(),
  note: z.string().trim().max(1000),
});
export type TypedLine = z.input<typeof lineSchema>;

export const saleSchema = z
  .object({
    id: z.uuid(),
    party_id: z.string({ error: E.customer }).min(1, E.customer),
    party_name: optionalText.pipe(z.string().max(120).nullable()),
    currency: z.string({ error: E.currency }).regex(/^[A-Z]{3}$/, E.currency),
    date: day(),
    until: day(),
    reference: optionalText.pipe(z.string().max(80).nullable()),
    tax_included: z
      .string()
      .optional()
      .transform((v) => v === "true"),
    notes: optionalText.pipe(z.string().max(2000).nullable()),
    lines: json(z.array(lineSchema).max(200), E.lines),
    revision: z.coerce.number().int().optional(),
    fx_rate: rateText,
    fx_divides: rateDivides,
    then: z.enum(["draft", "finish"]).default("draft"),
  })
  .superRefine((v, ctx) => {
    if (v.party_id === "new" && !v.party_name)
      ctx.addIssue({ code: "custom", path: ["party_name"], message: E.name });
    if (v.until < v.date) ctx.addIssue({ code: "custom", path: ["until"], message: E.dueBefore });
  });
export type Sale = z.output<typeof saleSchema>;

/** Nothing was written in it: such a line is left out without a word. */
export const emptyLine = (l: Pick<TypedLine, "description" | "price">) =>
  !l.description.trim() && !l.price.trim();

/** The lines for the database, or what is wrong with the first one that is not right. */
export function linesFor(
  lines: readonly TypedLine[],
  currency: string,
  country: string,
): { lines: Json[] } | { wrong: string } {
  const out: Json[] = [];
  for (const [i, l] of lines.entries()) {
    if (emptyLine(l)) continue;
    const quantity = decimalOf(l.quantity, country, 4);
    const price = priceOf(l.price, currency, country);
    const discount = l.discount.trim() ? decimalOf(l.discount, country, 2) : "0";
    const wrong = !l.description.trim()
      ? E.lineName
      : !quantity || Number(quantity) === 0
        ? E.lineQuantity
        : price === null
          ? E.linePrice
          : discount === null || Number(discount) > 100
            ? E.lineDiscount
            : null;
    if (wrong) return { wrong: E.line(i + 1, wrong) };
    out.push({
      item: l.item,
      description: l.description.trim(),
      quantity,
      price,
      discount,
      tax: l.tax,
      account: l.account,
      note: l.note.trim() || null,
    });
  }
  return { lines: out };
}

const method = z.enum(PAY_METHODS, { error: E.method });
const account = z.uuid({ error: E.account });
export const paymentSchema = z.object({
  id: z.uuid(),
  customer: z.uuid({ error: E.customer }),
  amount: typedAmount,
  method,
  account_id: account,
  date: day(),
  reference: optionalText.pipe(z.string().max(120).nullable()),
  uses: json(z.array(z.object({ invoice: z.uuid(), amount: typed })).max(500), E.settles),
  /** The currency of the invoices, when the money came in another one. */
  other: z.string().optional(),
  keep: z.string().optional(),
  fx_rate: rateText,
  fx_divides: rateDivides,
});

export const refundSchema = z.object({
  id: z.uuid(),
  credit: z.uuid(),
  currency: z.string(),
  amount: typedAmount,
  method,
  account_id: account,
  date: day(),
  reference: optionalText.pipe(z.string().max(120).nullable()),
  fx_rate: rateText,
  fx_divides: rateDivides,
});

export const creditNoteSchema = z.object({
  id: z.uuid(),
  invoice: z.uuid(),
  date: day(),
  reason: z.string({ error: E.reason }).trim().min(1, E.reason).max(500),
  lines: json(
    z
      .array(
        z.union([
          z.object({ line: z.uuid(), quantity: z.string().regex(/^\d+(\.\d+)?$/) }),
          z.object({ line: z.uuid(), amount: z.number().int().positive() }),
        ]),
      )
      .min(1)
      .max(200),
    E.nothing,
  ),
});

export const itemSchema = z.object({
  id: z.uuid(),
  name: z.string({ error: E.name }).trim().min(1, E.name).max(200),
  code: optionalText.pipe(z.string().max(40).nullable()),
  note: optionalText.pipe(z.string().max(1000).nullable()),
  currency: z.string().regex(/^[A-Z]{3}$/, E.currency),
  price: z.string({ error: E.price }).trim().min(1, E.price).max(30),
  tax: z.string().optional(),
  account_id: z.uuid({ error: E.category }),
  active: z.string().optional(),
});
