// What the forms of selling send, checked before the database sees it. The amounts stay as
// typed until the currency is known: lib/amounts.ts.
import { optionalText } from "@corex/product/fields";
import type { Json } from "@corex/db/types/finance";
import { z } from "zod";
import { words } from "@/words";
import { decimalOf, priceOf, typedAmount } from "./amounts";
import { rateDivides, rateText } from "./rates";
import { purposeReason } from "./schemas";

const E = words.selling.errors;
const B = words.buying.errors;
export const PAY_METHODS = ["cash", "mobile_money", "bank", "other"] as const;
export const day = (message = E.date) => z.iso.date({ error: message });
export const jsonField = <T>(schema: z.ZodType<T>, message: string) =>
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
export const lineSchema = z.object({
  item: z.uuid().nullable(),
  description: z.string().trim().max(500),
  quantity: typed,
  price: typed,
  discount: typed,
  tax: z.uuid().nullable(),
  account: z.uuid().nullable(),
  note: z.string().trim().max(1000),
  // On a bill: the tax as the supplier wrote it, and how much of it may be claimed back.
  taxAmount: typed.default(""),
  claim: typed.default(""),
  project: z.uuid().nullable().default(null),
  branch: z.uuid().nullable().default(null),
  /** On a bill: the line of a delivery this belongs to. */
  delivery: z.uuid().nullable().default(null),
  /** Goods that are counted have a category of their own, which the database knows. */
  counted: z.boolean().default(false),
});
export type TypedLine = z.input<typeof lineSchema>;

/** Another version of a draft (lib/versions.ts): the name of this one, and the one it was opened with. */
export const versionFields = {
  version: z.uuid().optional(),
  uses: z
    .union([z.uuid(), z.literal("")])
    .optional()
    .transform((v) => v || undefined),
};

export const typedLines = (message: string) => jsonField(z.array(lineSchema).max(200), message);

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
    lines: typedLines(E.lines),
    revision: z.coerce.number().int().optional(),
    ...versionFields,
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
export const emptyLine = (l: Pick<TypedLine, "description" | "price" | "taxAmount">) =>
  !l.description.trim() && !l.price.trim() && !l.taxAmount?.trim();

/** The lines for the database, or what is wrong with the first one that is not right. */
export function linesFor(
  lines: readonly TypedLine[],
  currency: string,
  country: string,
  /** On a bill every line needs its category, and can be only tax, as at customs (FIN-66). */
  buying = false,
): { lines: Json[] } | { wrong: string } {
  const out: Json[] = [];
  for (const [i, l] of lines.entries()) {
    if (emptyLine(l)) continue;
    const quantity = decimalOf(l.quantity, country, 4);
    const written = buying ? (l.taxAmount ?? "").trim() : "";
    const taxAmount = written ? priceOf(written, currency, country) : null;
    const price = written && !l.price.trim() ? 0 : priceOf(l.price, currency, country);
    const claim = buying && l.claim?.trim() ? decimalOf(l.claim, country, 2) : undefined;
    const discount = l.discount.trim() ? decimalOf(l.discount, country, 2) : "0";
    const wrong = !l.description.trim()
      ? E.lineName
      : !quantity || Number(quantity) === 0
        ? E.lineQuantity
        : price === null
          ? E.linePrice
          : discount === null || Number(discount) > 100
            ? E.lineDiscount
            : written && taxAmount === null
              ? B.taxAmount
              : written && !l.tax
                ? B.tax
                : claim === null || Number(claim ?? 0) > 100
                  ? B.claim
                  : buying && !l.account && !l.counted
                    ? B.category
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
      project: l.project ?? null,
      branch: l.branch ?? null,
      ...(buying ? { delivery: l.delivery ?? null } : {}),
      ...(written ? { tax_amount: taxAmount } : {}),
      // Nothing typed: what the settings say about this tax.
      ...(claim === undefined ? {} : { claim }),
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
  uses: jsonField(z.array(z.object({ invoice: z.uuid(), amount: typed })).max(500), E.settles),
  /** The currency of the invoices, when the money came in another one. */
  other: z.string().optional(),
  keep: z.string().optional(),
  /** The tax to keep back from a supplier (FIN-99). */
  tax: z.union([z.literal("").transform(() => undefined), z.uuid()]).optional(),
  fx_rate: rateText,
  fx_divides: rateDivides,
  purpose_reason: purposeReason,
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
  purpose_reason: purposeReason,
});

/** How many of goods that are counted came back into stock. */
const goods = z.number().min(0).max(1e10).optional();
export const creditNoteSchema = z.object({
  id: z.uuid(),
  invoice: z.uuid(),
  date: day(),
  reason: z.string({ error: E.reason }).trim().min(1, E.reason).max(500),
  lines: jsonField(
    z
      .array(
        z.union([
          z.object({ line: z.uuid(), quantity: z.string().regex(/^\d+(\.\d+)?$/), goods }),
          z.object({ line: z.uuid(), amount: z.number().int().positive(), goods }),
        ]),
      )
      .min(1)
      .max(200),
    E.nothing,
  ),
});

/** What stood in the form when it was opened, so nobody writes over a change of somebody else. */
export const wasField = z
  .string()
  .max(10_000)
  .optional()
  .transform((text) => {
    try {
      return z.record(z.string(), z.json()).parse(JSON.parse(text ?? ""));
    } catch {
      return null;
    }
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
  was: wasField,
  /** Asked where stock is in use (FIN-54). */
  stock: z.string().optional(),
  tracked: z.string().optional(),
  unit: optionalText.pipe(z.string().max(20).nullable()),
  low: z.string().trim().max(20).default(""),
});
