// Money that came in and went back: the cash report and the dashboards count the same rows.
import { selectAll } from "@corex/product/queries";
import { depositMoves } from "./deposits";
import type { ClinicDb } from "./supabase";

type PaymentRow = {
  id: string;
  invoice_id: string;
  amount_minor: number;
  currency: string;
  method: string;
  received_at: string;
  receipts: { number: number } | null;
  receipt_payments: { receipts: { number: number } | null } | null;
  deposit_uses: { id: string } | null;
};

/** Payments, refunds and deposits from `start` until `end`; cancelled payments do not count. */
export async function loadCash(db: ClinicDb, start: string, end: string) {
  const [paid, refunds, deposits] = await Promise.all([
    selectAll<PaymentRow>(
      (from, to) =>
        db
          .from("payments")
          .select(
            "id, invoice_id, amount_minor, currency, method, received_at, receipts(number), receipt_payments(receipts(number)), deposit_uses(id)",
          )
          .eq("status", "posted")
          .gte("received_at", start)
          .lt("received_at", end)
          .order("received_at")
          .order("id")
          .range(from, to) as unknown as PromiseLike<{ data: PaymentRow[]; error: null }>,
    ),
    selectAll((from, to) =>
      db
        .from("refunds")
        .select("id, invoice_id, paid_back_minor, currency, method, decided_at")
        .eq("status", "approved")
        .gt("paid_back_minor", 0)
        .gte("decided_at", start)
        .lt("decided_at", end)
        .order("id")
        .range(from, to),
    ),
    depositMoves(db, start, end),
  ]);
  // A deposit is in the cash box since the day it was checked, not since it came off a bill.
  return { payments: paid.filter((p) => !p.deposit_uses), refunds, deposits };
}
export type Cash = Awaited<ReturnType<typeof loadCash>>;

/** What is left of it for each currency, which are never added together. */
export function cashTotals(cash: Cash): Record<string, number> {
  const total: Record<string, number> = {};
  const add = (currency: string, minor: number) => {
    total[currency] = (total[currency] ?? 0) + minor;
  };
  for (const p of cash.payments) add(p.currency, Number(p.amount_minor));
  for (const r of cash.refunds) add(r.currency, -Number(r.paid_back_minor));
  for (const d of cash.deposits) add(d.currency, d.amount);
  return total;
}

/** Receipts written: one receipt can hold several ways of paying. */
export const receiptCount = (cash: Cash): number =>
  new Set(cash.payments.map((p) => (p.receipts ?? p.receipt_payments?.receipts)?.number ?? p.id))
    .size;
