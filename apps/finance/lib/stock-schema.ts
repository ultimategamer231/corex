// What the forms about stock send. A count is checked the same way on a device without internet.
import { optionalText } from "@corex/product/fields";
import { z } from "zod";
import { words } from "@/words";
import { decimalOf } from "./amounts";
import { rateDivides, rateText } from "./rates";
import { day, jsonField, typedLines } from "./sale-schema";

const W = words.stock;
const E = W.errors;
const note = optionalText.pipe(z.string().max(1000).nullable());
const typed = z.string().max(40);

export const countSchema = z.object({
  id: z.uuid(),
  date: day(E.date),
  note,
  lines: jsonField(
    z.array(z.object({ item: z.uuid(), name: z.string().max(200), counted: typed })).max(2000),
    E.lines,
  ),
});
export type CountInput = z.output<typeof countSchema>;

/** What was counted, for the database; or what is wrong with it. Lines left empty were not counted. */
export function countedOf(
  d: Pick<CountInput, "lines">,
  country: string,
): { lines: { item: string; counted: string }[] } | { wrong: string } {
  const lines = [];
  for (const l of d.lines) {
    if (!l.counted.trim()) continue;
    const counted = quantityOf(l.counted, country);
    if (counted === null) return { wrong: E.counted(l.name) };
    lines.push({ item: l.item, counted });
  }
  return lines.length > 0 ? { lines } : { wrong: E.lines };
}
/** A quantity as typed; 0 is one too. */
export const quantityOf = (text: string, country: string) => decimalOf(text, country, 4);

export const CHANGE_KINDS = ["lost", "used", "private", "start"] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];
export const isChangeKind = (v: unknown): v is ChangeKind => CHANGE_KINDS.some((k) => k === v);
export const START_FROM = ["stock", "cost", "new"] as const;

const choice = z
  .union([z.literal(""), z.uuid()])
  .optional()
  .transform((v) => v || null);
export const changeSchema = z
  .object({
    id: z.uuid(),
    kind: z.enum(CHANGE_KINDS),
    date: day(E.date),
    note,
    account: choice,
    project: choice,
    branch: choice,
    from: z.enum(START_FROM, { error: E.from }).optional(),
    lines: jsonField(
      z
        .array(z.object({ item: z.union([z.literal(""), z.uuid()]), quantity: typed, cost: typed }))
        .max(200),
      E.lines,
    ),
  })
  .superRefine((v, ctx) => {
    if (v.kind === "start" && !v.from)
      ctx.addIssue({ code: "custom", path: ["from"], message: E.from });
    if (v.kind === "used" && !v.account)
      ctx.addIssue({ code: "custom", path: ["account"], message: E.category });
  });

export const deliverySchema = z.object({
  id: z.uuid(),
  /** Empty when nobody ordered it: then the office writes down supplier and prices. */
  order: choice,
  contact: choice,
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .optional(),
  date: day(E.date),
  paper: optionalText.pipe(z.string().max(80).nullable()),
  note,
  lines: jsonField(
    z
      .array(
        z.object({
          order_line: z.uuid().optional(),
          item: z.union([z.literal(""), z.uuid()]).optional(),
          name: z.string().max(500).optional(),
          quantity: typed,
          price: typed.default(""),
        }),
      )
      .max(200),
    E.lines,
  ),
  fx_rate: rateText,
  fx_divides: rateDivides,
});

export const orderSchema = z
  .object({
    id: z.uuid(),
    party_id: z.string({ error: W.orders.errors.supplier }).min(1, W.orders.errors.supplier),
    party_name: optionalText.pipe(z.string().max(120).nullable()),
    currency: z.string().regex(/^[A-Z]{3}$/),
    date: day(E.date),
    expected: z
      .string()
      .optional()
      .transform((v) => v?.trim() || null)
      .pipe(day(E.date).nullable()),
    tax_included: z
      .string()
      .optional()
      .transform((v) => v === "true"),
    notes: optionalText.pipe(z.string().max(2000).nullable()),
    lines: typedLines(W.orders.errors.lines),
    revision: z.coerce.number().int().optional(),
    then: z.enum(["draft", "finish"]).default("draft"),
  })
  .superRefine((v, ctx) => {
    if (v.party_id === "new" && !v.party_name)
      ctx.addIssue({
        code: "custom",
        path: ["party_name"],
        message: words.selling.errors.name,
      });
    if (v.expected && v.expected < v.date)
      ctx.addIssue({ code: "custom", path: ["expected"], message: W.orders.errors.expected });
  });
