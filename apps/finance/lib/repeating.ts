import { priceLines } from "@corex/core/pricing";
import { rows } from "@corex/product/queries";
import { getAccess } from "@corex/product/subscription";
import { z } from "zod";
import type { RepeatValues } from "@/components/repeating/repeat-form";
import { words } from "@/words";
import { forInput } from "./amounts";
import { daysAfter, plainNumber } from "./form-starts";
import type { TypedLine } from "./sale-schema";
import type { FinanceDb } from "./supabase";
import { rateOn, type Tax } from "./tax-rates";

const W = words.repeating;
export type RepeatKind = "invoice" | "bill";
export const REPEAT_PATH = { invoice: "/invoices/repeating", bill: "/bills/repeating" } as const;

/** Makes everything whose day has come, a few at a time until the time is up. */
export async function makeRepeating(db: FinanceDb, milliseconds: number): Promise<number> {
  const end = Date.now() + milliseconds;
  let made = 0;
  for (;;) {
    const now = rows(await db.rpc("run_repeating", { p_limit: 25 }));
    made += now;
    if (now < 25 || Date.now() > end) return made;
  }
}

/** When the office opens the home page: what is due by now is there, also without the daily job. */
export async function makeDueNow(db: FinanceDb, today: string): Promise<number> {
  const { count } = await db
    .from("repeating")
    .select("id", { count: "exact", head: true })
    .eq("state", "running")
    .is("problem", null)
    .lte("next_on", today);
  if (!count || (await getAccess()).mode !== "open") return 0;
  // The home page opens also when this fails; the daily job tries it again.
  return (await db.rpc("run_repeating", { p_limit: 25 })).data ?? 0;
}

/** "Every month", "Every 3 months" */
export const rhythm = (every: string, count: number) =>
  W.every[every as keyof typeof W.every](count);

/** The lines as the database keeps them (linesFor). */
const lines = z.array(
  z.object({
    item: z.string().nullish(),
    description: z.string(),
    note: z.string().nullish(),
    quantity: z.coerce.number(),
    price: z.coerce.number(),
    discount: z.coerce.number().default(0),
    tax: z.string().nullish(),
    tax_amount: z.coerce.number().nullish(),
    claim: z.coerce.number().nullish(),
    account: z.string().nullish(),
    project: z.string().nullish(),
    branch: z.string().nullish(),
  }),
);
export const typedLines = (kept: unknown, currency: string, country: string): TypedLine[] =>
  lines.parse(kept).map((l) => ({
    item: l.item ?? null,
    description: l.description,
    quantity: plainNumber(l.quantity, country),
    price: forInput(l.price, currency, country),
    discount: l.discount ? plainNumber(l.discount, country) : "",
    tax: l.tax ?? null,
    account: l.account ?? null,
    note: l.note ?? "",
    taxAmount: l.tax_amount == null ? "" : forInput(l.tax_amount, currency, country),
    claim: l.claim == null ? "" : plainNumber(l.claim, country),
    project: l.project ?? null,
    branch: l.branch ?? null,
  }));

/** What the next one comes to. */
export function repeatTotal(
  r: { lines: unknown; tax_included: boolean; next_on: string },
  taxes: Tax[],
  rounding: "invoice" | "line",
): number {
  return priceLines(
    lines.parse(r.lines).map((l) => ({
      quantity: String(l.quantity),
      price: l.price,
      discount: String(l.discount),
      tax: rateOn(
        taxes.find((t) => t.id === l.tax),
        r.next_on,
      ),
      taxGiven: l.tax_amount ?? null,
    })),
    r.tax_included,
    rounding,
  ).total;
}

export async function loadRepeating(db: FinanceDb, kind: RepeatKind, id: string) {
  return db
    .from("repeating")
    .select("*, counterparties(name, email)")
    .eq("id", id)
    .eq("kind", kind)
    .maybeSingle()
    .then(rows);
}
export type Repeating = NonNullable<Awaited<ReturnType<typeof loadRepeating>>>;

export const repeatValues = (r: Repeating, country: string): RepeatValues => ({
  contact: r.contact_id,
  currency: r.currency,
  every: r.every as RepeatValues["every"],
  count: String(r.every_count),
  start: r.next_on,
  ends: r.ends_on ?? "",
  payDays: r.pay_days === null ? "" : String(r.pay_days),
  how: r.email ? "email" : r.finish ? "finish" : "draft",
  included: r.tax_included,
  reference: r.reference ?? "",
  notes: r.notes ?? "",
  lines: typedLines(r.lines, r.currency, country),
  revision: r.revision,
});

/** The day a month from now, for a new one that is made from a finished document. */
export const nextMonth = (day: string) => {
  const at = new Date(`${day}T00:00:00Z`);
  const want = at.getUTCDate();
  at.setUTCMonth(at.getUTCMonth() + 1);
  // 31 January and a month is the end of February.
  return at.getUTCDate() === want
    ? at.toISOString().slice(0, 10)
    : daysAfter(at.toISOString().slice(0, 10), -at.getUTCDate());
};
