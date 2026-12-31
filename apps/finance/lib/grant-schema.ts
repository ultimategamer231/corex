// What the forms about grants and shared costs send (F21).
import { optionalText } from "@corex/product/fields";
import { z } from "zod";
import { words } from "@/words";
import { typedAmount } from "./amounts";
import { rateDivides, rateText } from "./rates";
import { day, jsonField } from "./sale-schema";

const E = words.grants.errors;
const S = words.shared.errors;
const text = (most: number) => optionalText.pipe(z.string().max(most).nullable());
const choice = z
  .union([z.literal(""), z.uuid()])
  .optional()
  .transform((v) => v || null);
const dayOrNone = z
  .union([z.literal(""), z.iso.date()])
  .optional()
  .transform((v) => v || null);
const currency = z.string().regex(/^[A-Z]{3}$/);

export const KINDS = ["grant", "gift"] as const;
export const COUNTS = ["spent", "received"] as const;

const budgetLine = z.object({
  name: z.string().trim().max(120),
  amount: z.string().max(40),
  accounts: z.array(z.uuid()).max(200),
});
export type BudgetLine = z.input<typeof budgetLine>;

export const grantSchema = z
  .object({
    id: z.uuid(),
    seen: z.coerce.number().int().optional(),
    kind: z.enum(KINDS),
    name: z.string({ error: E.name }).trim().min(1, E.name).max(120),
    code: text(60),
    purpose: text(1000),
    donor: z.string().default(""),
    donor_name: text(80),
    currency,
    amount: z.string().trim().max(24).default(""),
    starts_on: dayOrNone,
    ends_on: dayOrNone,
    report_on: dayOrNone,
    account: choice,
    counts: z.enum(COUNTS).default("spent"),
    income: choice,
    lines: jsonField(z.array(budgetLine).max(60), E.lineName),
    projects: jsonField(z.array(z.uuid()).max(200), words.money.errors.amount),
    rate: rateText,
    rate_divides: rateDivides,
    rate_from: dayOrNone,
  })
  .superRefine((d, ctx) => {
    const wrong = (field: string, message: string) => {
      ctx.addIssue({ code: "custom", path: [field], message });
    };
    if (d.kind === "grant" && !d.donor) wrong("donor", E.donor);
    if (d.donor === "new" && !d.donor_name) wrong("donor_name", E.donorName);
    if (d.kind === "grant" && !d.amount) wrong("amount", E.amount);
    if (d.starts_on && d.ends_on && d.ends_on < d.starts_on) wrong("ends_on", E.last);
    if (d.kind === "grant" && d.lines.some((l) => !l.name)) wrong("lines", E.lineName);
  });

export const rateSchema = z.object({
  id: z.uuid(),
  from: day(),
  rate: rateText.refine((v) => v !== null, E.rate),
  rate_divides: rateDivides,
});

export const finishSchema = z.object({
  id: z.uuid(),
  rest: z.enum(["keep", "waive"]).optional(),
  reason: text(500),
});

export const backSchema = z.object({
  id: z.uuid(),
  grant: z.uuid(E.grant),
  account: z.uuid(words.money.errors.account),
  date: day(),
  amount: typedAmount,
  reference: text(80),
  fx_rate: rateText,
  fx_divides: rateDivides,
});

export const allowSchema = z.object({
  id: z.uuid(),
  grant: choice,
  amount: typedAmount,
  reason: z.string({ error: E.why }).trim().min(3, E.why).max(500),
});

const part = z.object({ project: z.uuid().nullable(), share: z.string().max(20) });
export type SharePart = z.input<typeof part>;
export const sharedSchema = z.object({
  id: z.uuid(),
  name: z.string({ error: E.name }).trim().min(1, E.name).max(120),
  note: text(1000),
  from: day(S.from),
  parts: jsonField(z.array(part).min(2).max(50), S.parts),
});
