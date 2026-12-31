// Validation shared by the server actions and the offline forms (SPEC.md 10): an entry
// saved on the device is checked with the same rules before and after sync.
import { z } from "zod";
import { optionalText } from "@corex/product/fields";
import { words } from "@/words";
import { typedAmount } from "./amounts";
import { rateDivides, rateText } from "./rates";

const E = words.money.errors;
const day = z.iso.date({ error: E.date });
const account = z.uuid({ error: E.account });

/** A tax inside the amount, and what the receipt says it is; without that it is worked out. */
const tax = z
  .union([z.literal(""), z.uuid()], { error: E.tax })
  .optional()
  .transform((v) => v || null);
/** A project or a branch; nothing chosen is the same as not asked. */
const label = z
  .union([z.literal(""), z.uuid()])
  .nullish()
  .transform((v) => v || null);
/** Why money with another purpose is used, from the Owner (FIN-59). */
export const purposeReason = z.string().trim().max(500).optional();
const taxAmount = z.string().trim().max(40).optional();

/** The parts of a split amount, as the form writes them: [{account, amount, tax}] in JSON. */
const parts = z
  .string()
  .optional()
  .transform((v, ctx) => {
    if (!v) return null;
    const read = z
      .array(
        z.object({
          account: z.uuid(),
          amount: typedAmount,
          tax,
          tax_amount: taxAmount,
          project: label,
          branch: label,
        }),
      )
      .min(1)
      .max(50)
      .safeParse(readJson(v));
    if (read.success) return read.data;
    ctx.addIssue({ code: "custom", message: E.partsAll });
    return z.NEVER;
  });
function readJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Money in or out. `type` keeps the words that devices already hold in their waiting work. */
export const entrySchema = z
  .object({
    id: z.uuid(),
    type: z.enum(["income", "expense"]),
    date: day,
    account_id: account,
    /** All of it for one thing, or `parts`. */
    category_id: z.string().optional(),
    tax,
    tax_amount: taxAmount,
    project: label,
    branch: label,
    parts,
    counterparty_id: z.string().optional(),
    contact_name: optionalText.pipe(z.string().max(120).nullable()),
    amount: typedAmount,
    fx_rate: rateText,
    fx_divides: rateDivides,
    memo: optionalText,
    reference: optionalText,
    purpose_reason: purposeReason,
  })
  .superRefine((v, ctx) => {
    if (!v.parts && !z.uuid().safeParse(v.category_id).success)
      ctx.addIssue({ code: "custom", path: ["category_id"], message: E.category });
    if (v.counterparty_id === "new" && !v.contact_name)
      ctx.addIssue({ code: "custom", path: ["contact_name"], message: E.name });
  });
export type Entry = z.output<typeof entrySchema>;

/** Money from one own account to another, or to a person of the staff. */
export const moveSchema = z.object({
  id: z.uuid(),
  date: day,
  account_id: account,
  to_account_id: account,
  amount: typedAmount,
  to_amount: typedAmount.optional().or(z.literal("")),
  fee: typedAmount.optional().or(z.literal("")),
  fx_rate: rateText,
  fx_divides: rateDivides,
  memo: optionalText,
  purpose_reason: purposeReason,
});
export type Move = z.output<typeof moveSchema>;

export const giveSchema = z
  .object({
    id: z.uuid(),
    date: day,
    account_id: account,
    person: z.string().optional(),
    person_name: optionalText.pipe(z.string().max(80).nullable()),
    amount: typedAmount,
    fx_rate: rateText,
    fx_divides: rateDivides,
    memo: optionalText,
  })
  .superRefine((v, ctx) => {
    if (v.person === "" || v.person === undefined)
      ctx.addIssue({ code: "custom", path: ["person"], message: E.name });
    if (v.person === "new" && !v.person_name)
      ctx.addIssue({ code: "custom", path: ["person_name"], message: E.name });
  });
