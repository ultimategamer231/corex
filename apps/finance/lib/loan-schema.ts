// What the forms about loans send (FIN-56).
import { optionalText } from "@corex/product/fields";
import { z } from "zod";
import { words } from "@/words";
import { decimalOf, minorOf, typedAmount } from "./amounts";
import { rateDivides, rateText } from "./rates";
import { purposeReason } from "./schemas";
import { day } from "./sale-schema";

const E = words.loans.errors;
const text = (most: number) => optionalText.pipe(z.string().max(most).nullable());
const optional = z.string().trim().max(24).default("");

export const WAYS = ["equal", "parts", "flat", "end"] as const;
export const EVERY = ["month", "week"] as const;

const terms = {
  percent: z.string({ error: E.percent }).trim().min(1, E.percent).max(12),
  way: z.enum(WAYS, { error: E.way }),
  every: z.enum(EVERY),
  payments: z.coerce
    .number({ error: E.payments })
    .int(E.payments)
    .min(1, E.payments)
    .max(600, E.payments),
  first_on: day(E.first),
  each: optional,
};
const about = {
  name: z.string({ error: E.name }).trim().min(1, E.name).max(160),
  party_id: z.string().default(""),
  party_name: text(120),
  note: text(1000),
};

const nameNew = (
  v: { party_id: string; party_name: string | null },
  ctx: { addIssue: (issue: { code: "custom"; path: string[]; message: string }) => void },
) => {
  if (v.party_id === "new" && !v.party_name)
    ctx.addIssue({ code: "custom", path: ["party_name"], message: E.lender });
};

export const loanSchema = z
  .object({
    id: z.uuid(),
    ...about,
    ...terms,
    got: z.enum(["money", "books"], { error: E.got }),
    account: z.union([z.literal(""), z.uuid()]).default(""),
    currency: z.string().regex(/^[A-Z]{3}$/),
    amount: typedAmount,
    day: day(E.day),
    reference: text(80),
    fx_rate: rateText,
    fx_divides: rateDivides,
  })
  .superRefine((v, ctx) => {
    nameNew(v, ctx);
    if (v.got === "money" && !v.account)
      ctx.addIssue({ code: "custom", path: ["account"], message: E.account });
  });

export const changeLoanSchema = z
  .object({ id: z.uuid(), ...about, ...terms, revision: z.coerce.number().int() })
  .superRefine(nameNew);

export const paySchema = z.object({
  id: z.uuid(),
  loan: z.uuid(),
  date: day(E.day),
  account: z.uuid(E.account),
  amount: typedAmount,
  interest: z.string({ error: E.interest }).trim().min(1, E.interest).max(24),
  paid: optional,
  after: z.enum(["shorter", "smaller"]).default("shorter"),
  reference: text(80),
  fx_rate: rateText,
  fx_divides: rateDivides,
  purpose_reason: purposeReason,
});

/** What the plan is made of, while somebody types; null as long as something is missing. */
export function planOf(
  v: {
    amount: number | null;
    percent: string;
    way: string;
    every: string;
    payments: string;
    first_on: string;
    each: string;
  },
  currency: string,
  country: string,
) {
  const percent = decimalOf(v.percent, country, 4);
  const payments = /^\d{1,3}$/.test(v.payments.trim()) ? Number(v.payments) : 0;
  const each = v.each.trim() ? minorOf(v.each, currency, country) : undefined;
  if (!v.amount || percent === null || payments < 1 || payments > 600 || each === null) return null;
  if (!/^\d{4}-\d\d-\d\d$/.test(v.first_on)) return null;
  return {
    way: v.way,
    amount: v.amount,
    percent: Number(percent),
    every: v.every,
    payments,
    first_on: v.first_on,
    each,
  };
}
export type PlanInput = NonNullable<ReturnType<typeof planOf>>;
