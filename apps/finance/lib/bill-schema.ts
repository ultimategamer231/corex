// What the forms of buying send, checked before the database sees it.
import { optionalText } from "@corex/product/fields";
import { z } from "zod";
import { words } from "@/words";
import { rateDivides, rateText } from "./rates";
import { day, jsonField, typedLines, versionFields } from "./sale-schema";

const W = words.buying;
const E = words.selling.errors;

export const billSchema = z
  .object({
    id: z.uuid(),
    party_id: z.string({ error: W.errors.supplier }).min(1, W.errors.supplier),
    party_name: optionalText.pipe(z.string().max(120).nullable()),
    number: optionalText.pipe(z.string().max(60).nullable()),
    currency: z.string({ error: E.currency }).regex(/^[A-Z]{3}$/, E.currency),
    date: day(),
    until: z
      .string()
      .optional()
      .transform((v) => v?.trim() || null)
      .pipe(day().nullable()),
    tax_included: z
      .string()
      .optional()
      .transform((v) => v === "true"),
    notes: optionalText.pipe(z.string().max(2000).nullable()),
    goods: optionalText.pipe(z.uuid().nullable()),
    lines: typedLines(E.lines),
    /** The photos of a draft that stay. One field comes as a text, more as a list. */
    keep: z
      .union([z.uuid(), z.array(z.uuid()).max(20)])
      .optional()
      .transform((v) => (v === undefined ? [] : [v].flat())),
    revision: z.coerce.number().int().optional(),
    ...versionFields,
    fx_rate: rateText,
    fx_divides: rateDivides,
    then: z.enum(["draft", "finish"]).default("draft"),
  })
  .superRefine((v, ctx) => {
    if (v.party_id === "new" && !v.party_name)
      ctx.addIssue({ code: "custom", path: ["party_name"], message: E.name });
    if (v.until && v.until < v.date)
      ctx.addIssue({ code: "custom", path: ["until"], message: E.dueBefore });
  });
export type BillInput = z.output<typeof billSchema>;

export const supplierNoteSchema = z.object({
  id: z.uuid(),
  invoice: z.uuid(),
  date: day(),
  number: optionalText.pipe(z.string().max(60).nullable()),
  reason: z.string({ error: E.reason }).trim().min(1, E.reason).max(500),
  lines: jsonField(
    z
      .array(
        z.object({
          line: z.uuid(),
          amount: z.number().int().positive(),
          /** Of goods that are counted: how many go back to the supplier. */
          quantity: z.number().positive().max(1e10).optional(),
        }),
      )
      .min(1)
      .max(200),
    E.nothing,
  ),
});
