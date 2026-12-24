import { patientsOf } from "./bills";
import { METHODS, receiptNo } from "./clinic";
import { rows } from "@corex/product/queries";
import type { ClinicDb } from "./supabase";

export const REFUND_TABS = {
  waiting: "Waiting",
  approved: "Approved",
  refused: "Refused",
} as const;
export type RefundTab = keyof typeof REFUND_TABS;

export const methodLabel = (method: string) => METHODS[method as keyof typeof METHODS] ?? method;

const COLUMNS =
  "id, invoice_id, kind, invoice_line_id, payment_id, amount_minor, paid_back_minor, currency, method, reference, reason, status, asked_by, asked_at, decided_by, decided_at, decision_note, invoices(number, party_id), invoice_lines(description)";

/** The refunds of one tab, newest first; what waits is answered oldest first. */
export async function loadRefunds(db: ClinicDb, tab: RefundTab, from: number, to: number) {
  const waiting = tab === "waiting";
  const result = await db
    .from("refunds")
    .select(COLUMNS, { count: "exact" })
    .eq("status", tab)
    .order(waiting ? "asked_at" : "decided_at", { ascending: waiting })
    .order("id")
    .range(from, to);
  const list = rows(result);
  const [names, people] = await Promise.all([
    patientsOf(db, list.map((r) => r.invoices?.party_id ?? "").filter(Boolean)),
    db.rpc("refund_people").then(rows),
  ]);
  const person = new Map(people.map((p) => [p.user_id, p.display_name]));
  return {
    count: result.count ?? 0,
    list: list.map((r) => ({
      ...r,
      patient: names.get(r.invoices?.party_id ?? "") ?? { name: "Patient", number: "" },
      what:
        r.kind === "payment" ? "Payment typed by mistake" : (r.invoice_lines?.description ?? ""),
      askedBy: person.get(r.asked_by ?? "") ?? "Former colleague",
      decidedBy: person.get(r.decided_by ?? "") ?? "Former colleague",
    })),
  };
}

export type RefundRow = Awaited<ReturnType<typeof loadRefunds>>["list"][number];

/** What the Admin looks at before deciding: the bill, how it was paid, and was it done. */
export async function refundFacts(db: ClinicDb, refund: RefundRow) {
  const [payments, balance, charge] = await Promise.all([
    db
      .from("payments")
      .select("method, received_by, receipts(number), receipt_payments(receipts(number))")
      .eq("invoice_id", refund.invoice_id)
      .eq("status", "posted")
      .order("received_at")
      .order("id")
      .then(rows),
    db
      .from("invoice_balances")
      .select("total_minor, paid_minor")
      .eq("invoice_id", refund.invoice_id)
      .maybeSingle()
      .then(rows),
    refund.invoice_line_id
      ? db
          .from("charges")
          .select("done_at, source")
          .eq("invoice_line_id", refund.invoice_line_id)
          .maybeSingle()
          .then(rows)
      : Promise.resolve(null),
  ]);
  const due = Number(balance?.total_minor ?? 0) - Number(balance?.paid_minor ?? 0);
  return {
    receipts: [
      ...new Set(
        payments
          .map((p) => p.receipts?.number ?? p.receipt_payments?.receipts?.number)
          .filter((n) => n !== undefined)
          .map(receiptNo),
      ),
    ],
    methods: [...new Set(payments.map((p) => methodLabel(p.method)))],
    takenBy: new Set(payments.map((p) => p.received_by)),
    /** Money that goes back when it is approved now. */
    back:
      refund.kind === "payment"
        ? Number(refund.amount_minor)
        : Math.max(0, Number(refund.amount_minor) - due),
    charge,
  };
}
