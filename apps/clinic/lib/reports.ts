// Reports (SPEC.md 8.4). Each builds one table that the screen, the PDF and the Excel
// export all render, so exports always match the screen for the same filters.
import { formatDateTime } from "@corex/core/dates";
import { CURRENCIES } from "@corex/core/money";
import { dateOf, dayBounds, METHODS, receiptNo, shiftDay } from "./clinic";
import { personName } from "@corex/product/format";
import { rows, selectAll, selectIn } from "@corex/product/queries";
import type { Cell, MoneyCell, Period, ReportTable } from "@corex/product/report-table";
import { depositMoves } from "./deposits";
import type { ClinicDb } from "./supabase";

export const REPORTS = {
  cash: "Daily cash report",
  services: "Revenue by service",
  refunds: "Refunds and discounts",
  visits: "Visits by period",
} as const;
export type ReportKind = keyof typeof REPORTS;

const periodText = (p: Period) => (p.from === p.to ? p.from : `${p.from} to ${p.to}`);
const money = (minor: number, currency: string): MoneyCell => ({ minor, currency });

/** The period as instants in the organization's time zone. */
function bounds(period: Period, timezone: string) {
  return {
    start: dayBounds(period.from, timezone).start,
    end: dayBounds(shiftDay(period.to, 1), timezone).start,
  };
}

type Bill = { id: string; number: number | null; party_id: string };

/** The number and the patient of each bill, for reports that list payments or refunds. */
async function billNames(db: ClinicDb, ids: string[]) {
  const invoices = await selectIn<Bill>(
    ids,
    (group) =>
      db.from("invoices").select("id, number, party_id").in("id", group) as unknown as PromiseLike<{
        data: Bill[];
        error: null;
      }>,
  );
  const patients = await selectIn(
    invoices.map((i) => i.party_id),
    (group) => db.from("patients").select("id, first_name, middle_name, last_name").in("id", group),
  );
  const name = new Map(patients.map((p) => [p.id, personName(p)]));
  const bill = new Map(invoices.map((i) => [i.id, i]));
  return (id: string): [string, string] => {
    const found = bill.get(id);
    return [found?.number ? `No. ${found.number}` : "-", name.get(found?.party_id ?? "") ?? ""];
  };
}

const methodOf = (method: string) => METHODS[method as keyof typeof METHODS] ?? method;
/** One cell for each currency; amounts in USD and LRD are never added together. */
const perCurrency = (minor: number, currency: string): Cell[] =>
  CURRENCIES.map((c) => (currency === c ? money(minor, c) : ""));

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

/**
 * Money received and given back in the period, one row for each way of paying, with USD
 * and LRD in separate columns. Voided payments are left out, so the totals are what the
 * cash box, the phone and the bank must show (CLN-07, CLN-29).
 */
export async function cashReport(
  db: ClinicDb,
  period: Period,
  timezone: string,
): Promise<ReportTable> {
  const b = bounds(period, timezone);
  const [paid, refunds, deposits] = await Promise.all([
    selectAll<PaymentRow>(
      (from, to) =>
        db
          .from("payments")
          .select(
            "id, invoice_id, amount_minor, currency, method, received_at, receipts(number), receipt_payments(receipts(number)), deposit_uses(id)",
          )
          .eq("status", "posted")
          .gte("received_at", b.start)
          .lt("received_at", b.end)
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
        .gte("decided_at", b.start)
        .lt("decided_at", b.end)
        .order("id")
        .range(from, to),
    ),
    depositMoves(db, b.start, b.end),
  ]);
  // A deposit is in the cash box since the day it was checked, not since it came off a bill.
  const payments = paid.filter((p) => !p.deposit_uses);
  const entries = [
    ...payments.map((p) => {
      const receipt = p.receipts ?? p.receipt_payments?.receipts;
      return {
        at: p.received_at,
        paper: receipt ? receiptNo(receipt.number) : "-",
        amount: Number(p.amount_minor),
        ...p,
      };
    }),
    ...refunds.map((r) => ({
      at: r.decided_at ?? "",
      paper: "Refund",
      amount: -Number(r.paid_back_minor),
      ...r,
    })),
    ...deposits.map((d) => ({ ...d, paper: d.amount < 0 ? "Deposit back" : "Deposit" })),
  ].sort((x, y) => Date.parse(x.at) - Date.parse(y.at));
  const bill = await billNames(
    db,
    entries.flatMap((e) => ("invoice_id" in e ? [e.invoice_id] : [])),
  );
  const totals: Record<string, number> = { USD: 0, LRD: 0 };
  for (const e of entries) totals[e.currency] = (totals[e.currency] ?? 0) + e.amount;
  const count = (n: number, one: string) => (n ? `, ${n} ${one}${n === 1 ? "" : "s"}` : "");
  return {
    slug: "cash-report",
    title: REPORTS.cash,
    subtitle: `${periodText(period)}. Money received, less money given back. Voided payments are not counted.`,
    columns: [
      { label: "Received" },
      { label: "Receipt" },
      { label: "Bill" },
      { label: "Patient" },
      { label: "Method" },
      ...CURRENCIES.map((c) => ({ label: c, numeric: true })),
    ],
    rows: entries.map((e) => [
      formatDateTime(e.at, timezone),
      e.paper,
      ...("invoice_id" in e ? bill(e.invoice_id) : ["-", e.name]),
      methodOf(e.method),
      ...perCurrency(e.amount, e.currency),
    ]),
    total: [
      "Total",
      `${payments.length} payments${count(deposits.length, "deposit")}${count(refunds.length, "refund")}`,
      "",
      "",
      "",
      ...CURRENCIES.map((c) => money(totals[c] ?? 0, c)),
    ],
  };
}

type BillFacts = { currency: string; status: string; issue_date: string | null };
type LineRow = {
  description: string;
  quantity: number;
  amount_minor: number;
  invoices: BillFacts | null;
};
type ReductionRow = {
  kind: string;
  amount_minor: number;
  invoice_lines: { description: string } | null;
  invoices: BillFacts | null;
};

/** Services billed on bills issued in the period, less what was not given and discounts. */
export async function servicesReport(db: ClinicDb, period: Period): Promise<ReportTable> {
  const [lines, reductions] = await Promise.all([
    selectAll<LineRow>(
      (from, to) =>
        db
          .from("invoice_lines")
          .select(
            "description, quantity, amount_minor, invoices!inner(currency, status, issue_date)",
          )
          .gte("invoices.issue_date", period.from)
          .lte("invoices.issue_date", period.to)
          .neq("invoices.status", "void")
          .neq("invoices.status", "draft")
          .order("description")
          .order("id")
          .range(from, to) as unknown as PromiseLike<{ data: LineRow[]; error: null }>,
    ),
    selectAll<ReductionRow>(
      (from, to) =>
        db
          .from("bill_reductions")
          .select(
            "kind, amount_minor, invoice_lines(description), invoices!inner(currency, status, issue_date)",
          )
          .gte("invoices.issue_date", period.from)
          .lte("invoices.issue_date", period.to)
          .neq("invoices.status", "void")
          .order("id")
          .range(from, to) as unknown as PromiseLike<{ data: ReductionRow[]; error: null }>,
    ),
  ]);
  const byService = new Map<string, { quantity: number; USD: number; LRD: number }>();
  const discount = { USD: 0, LRD: 0 };
  const add = (name: string, quantity: number, amount: number, currency: string) => {
    const s = byService.get(name) ?? { quantity: 0, USD: 0, LRD: 0 };
    s.quantity += quantity;
    if (currency === "USD" || currency === "LRD") s[currency] += amount;
    byService.set(name, s);
  };
  for (const l of lines)
    if (l.invoices)
      add(l.description, Number(l.quantity), Number(l.amount_minor), l.invoices.currency);
  for (const r of reductions) {
    const c = r.invoices?.currency;
    if (c !== "USD" && c !== "LRD") continue;
    if (r.invoice_lines) add(r.invoice_lines.description, 0, -Number(r.amount_minor), c);
    else discount[c] -= Number(r.amount_minor);
  }
  const sorted = [...byService.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const sum = (key: "USD" | "LRD") => sorted.reduce((t, [, s]) => t + s[key], discount[key]);
  const quantity = sorted.reduce((t, [, s]) => t + s.quantity, 0);
  return {
    slug: "revenue-by-service",
    title: REPORTS.services,
    subtitle: `${periodText(period)}. Billed on issued bills, less what was not given; void bills are not counted.`,
    columns: [
      { label: "Service" },
      { label: "Quantity", numeric: true },
      ...CURRENCIES.map((c) => ({ label: c, numeric: true })),
    ],
    rows: [
      ...sorted.map(([service, s]) => [
        service,
        String(s.quantity),
        money(s.USD, "USD"),
        money(s.LRD, "LRD"),
      ]),
      ...(discount.USD || discount.LRD
        ? [["Discounts", "", money(discount.USD, "USD"), money(discount.LRD, "LRD")]]
        : []),
    ],
    total: ["Total", String(quantity), money(sum("USD"), "USD"), money(sum("LRD"), "LRD")],
  };
}

/** Everything that came off a bill in the period, with both names (CLN-30, CLN-32). */
export async function refundsReport(
  db: ClinicDb,
  period: Period,
  timezone: string,
): Promise<ReportTable> {
  const b = bounds(period, timezone);
  const [refunds, discounts, people] = await Promise.all([
    selectAll((from, to) =>
      db
        .from("refunds")
        .select(
          "id, invoice_id, kind, amount_minor, paid_back_minor, currency, reason, asked_by, decided_by, decided_at, invoice_lines(description)",
        )
        .eq("status", "approved")
        .gte("decided_at", b.start)
        .lt("decided_at", b.end)
        .order("id")
        .range(from, to),
    ),
    selectAll((from, to) =>
      db
        .from("bill_reductions")
        .select("id, invoice_id, amount_minor, reason, created_by, created_at, invoices(currency)")
        .eq("kind", "discount")
        .gte("created_at", b.start)
        .lt("created_at", b.end)
        .order("id")
        .range(from, to),
    ),
    db.rpc("refund_people").then(rows),
  ]);
  const person = new Map(people.map((p) => [p.user_id, p.display_name]));
  const who = (id: string | null) => person.get(id ?? "") ?? "";
  const entries = [
    ...refunds.map((r) => ({
      at: r.decided_at ?? "",
      kind: r.kind === "payment" ? "Payment cancelled" : "Refund",
      bill: r.invoice_id,
      why: [r.invoice_lines?.description, r.reason].filter(Boolean).join(": "),
      asked: who(r.asked_by),
      decided: who(r.decided_by),
      currency: r.currency,
      amount: Number(r.amount_minor),
      back: Number(r.paid_back_minor ?? 0),
    })),
    ...discounts.map((d) => ({
      at: d.created_at,
      kind: "Discount",
      bill: d.invoice_id,
      why: d.reason,
      asked: "",
      decided: who(d.created_by),
      currency: d.invoices?.currency ?? "",
      amount: Number(d.amount_minor),
      back: 0,
    })),
  ].sort((x, y) => Date.parse(x.at) - Date.parse(y.at));
  const bill = await billNames(
    db,
    entries.map((e) => e.bill),
  );
  const given = (c: string) =>
    entries.filter((e) => e.currency === c).reduce((t, e) => t + e.back, 0);
  return {
    slug: "refunds-and-discounts",
    title: REPORTS.refunds,
    subtitle: `${periodText(period)}. What came off bills, who asked and who decided. The total is the money given back.`,
    columns: [
      { label: "Decided" },
      { label: "Kind" },
      { label: "Bill" },
      { label: "Patient" },
      { label: "For" },
      { label: "Asked by" },
      { label: "Decided by" },
      { label: "Amount", numeric: true },
      { label: "Given back", numeric: true },
    ],
    rows: entries.map((e) => [
      formatDateTime(e.at, timezone),
      e.kind,
      ...bill(e.bill),
      e.why,
      e.asked,
      e.decided,
      money(e.amount, e.currency),
      e.back ? money(e.back, e.currency) : "",
    ]),
    totals: CURRENCIES.filter((c) => given(c) > 0).map((c) => [
      `Total ${c}`,
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      money(given(c), c),
    ]),
  };
}

/** Visits opened per day in the period, with the number of different patients. */
export async function visitsReport(
  db: ClinicDb,
  period: Period,
  timezone: string,
): Promise<ReportTable> {
  const b = bounds(period, timezone);
  type Row = { patient_id: string; opened_at: string };
  const visits = await selectAll<Row>(
    (from, to) =>
      db
        .from("encounters")
        .select("patient_id, opened_at")
        .gte("opened_at", b.start)
        .lt("opened_at", b.end)
        .order("opened_at")
        .order("id")
        .range(from, to) as unknown as PromiseLike<{ data: Row[]; error: null }>,
  );
  const days = new Map<string, { visits: number; patients: Set<string> }>();
  for (const v of visits) {
    const d = dateOf(v.opened_at, timezone);
    const day = days.get(d) ?? { visits: 0, patients: new Set<string>() };
    day.visits += 1;
    day.patients.add(v.patient_id);
    days.set(d, day);
  }
  return {
    slug: "visits",
    title: REPORTS.visits,
    subtitle: `${periodText(period)}. Days without visits are left out.`,
    columns: [
      { label: "Day" },
      { label: "Visits", numeric: true },
      { label: "Patients", numeric: true },
    ],
    rows: [...days.entries()].map(([d, s]) => [d, String(s.visits), String(s.patients.size)]),
    total: ["Total", String(visits.length), String(new Set(visits.map((v) => v.patient_id)).size)],
  };
}
