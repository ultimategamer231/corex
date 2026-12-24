// Reports (SPEC.md 8.4). Each builds one table that the screen, the PDF and the Excel
// export all render, so exports always match the screen for the same filters.
import { formatDateTime } from "@corex/core/dates";
import { CURRENCIES } from "@corex/core/money";
import { dateOf, dayBounds, METHODS, receiptNo, shiftDay } from "./clinic";
import { personName } from "@corex/product/format";
import { rows, selectAll, selectIn } from "@corex/product/queries";
import type { Cell, MoneyCell, Period, ReportTable } from "@corex/product/report-table";
import { loadCash } from "./cash";
import type { FeatureId } from "./features";
import { unpaidBills } from "./unpaid";
import { ADMIN, hasAnyRole, PHARMACY_VIEW, REPORTS_MONEY, type Role } from "./roles";
import type { ClinicDb } from "./supabase";

type Report = {
  label: string;
  roles: readonly Role[];
  feature?: FeatureId;
  /** As things are now, so it has no days to choose. */
  now?: true;
};
export const REPORTS = {
  cash: { label: "Daily cash report", roles: REPORTS_MONEY },
  services: { label: "Revenue by service", roles: REPORTS_MONEY },
  unpaid: { label: "Unpaid bills", roles: REPORTS_MONEY, now: true },
  refunds: { label: "Refunds and discounts", roles: REPORTS_MONEY },
  visits: { label: "Visits by period", roles: REPORTS_MONEY },
  doctors: { label: "Visits by doctor", roles: REPORTS_MONEY },
  lab: { label: "Lab tests", roles: ["admin", "lab"], feature: "lab_tests" },
  wards: { label: "Wards and beds", roles: ADMIN, feature: "wards" },
  medicines: { label: "Medicines", roles: PHARMACY_VIEW, feature: "pharmacy" },
} as const satisfies Record<string, Report>;
export type ReportKind = keyof typeof REPORTS;

/** The reports for these roles, with the features that are on. */
export function reportsFor(roles: readonly string[], on: ReadonlySet<FeatureId>): ReportKind[] {
  return (Object.keys(REPORTS) as ReportKind[]).filter((k) => {
    const r: Report = REPORTS[k];
    return hasAnyRole(roles, r.roles) && (!r.feature || on.has(r.feature));
  });
}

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
  const { payments, refunds, deposits } = await loadCash(db, b.start, b.end);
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
    title: REPORTS.cash.label,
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
    title: REPORTS.services.label,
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
    title: REPORTS.refunds.label,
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
export async function visitsReport(db: ClinicDb, period: Period): Promise<ReportTable> {
  const args = { p_from: period.from, p_to: period.to };
  const [days, doctors] = await Promise.all([
    selectAll((from, to) => db.rpc("visits_by_day", args).order("day").range(from, to)),
    db.rpc("visits_by_doctor", args).then(rows),
  ]);
  const all = doctors.find((d) => d.doctor_id === null);
  return {
    slug: "visits",
    title: REPORTS.visits.label,
    subtitle: `${periodText(period)}. Days without visits are left out. In the total a patient counts once.`,
    columns: [
      { label: "Day" },
      { label: "Visits", numeric: true },
      { label: "Patients", numeric: true },
    ],
    rows: days.map((d) => [d.day, d.visits, d.patients]),
    total: ["Total", all?.visits ?? 0, all?.patients ?? 0],
  };
}

const minutesText = (n: number | null) => (n === null ? "-" : `${n} min`);

/** How many patients each doctor saw, and how many came for the first time. */
export async function doctorsReport(db: ClinicDb, period: Period): Promise<ReportTable> {
  const list = rows(await db.rpc("visits_by_doctor", { p_from: period.from, p_to: period.to }));
  const line = (d: (typeof list)[number], name: string): Cell[] => [
    name,
    d.visits,
    d.patients,
    d.new_patients,
    minutesText(d.minutes),
  ];
  const all = list.find((d) => d.doctor_id === null);
  return {
    slug: "visits-by-doctor",
    title: REPORTS.doctors.label,
    subtitle: `${periodText(period)}. In the total a patient who saw two doctors counts once.`,
    columns: [
      { label: "Doctor" },
      { label: "Visits", numeric: true },
      { label: "Patients", numeric: true },
      { label: "New patients", numeric: true },
      { label: "Usual length", numeric: true },
    ],
    rows: list
      .filter((d) => d.doctor_id !== null)
      .map((d) => line(d, (d.name as string | null) ?? "Former colleague")),
    total: all ? line(all, "Total") : undefined,
  };
}

/** Bills with something still to pay today, the oldest first. */
export async function unpaidReport(db: ClinicDb, timezone: string): Promise<ReportTable> {
  const list = (await unpaidBills(db)).map((b) => ({
    ...b,
    total: Number(b.total_minor),
    paid: Number(b.paid_minor),
  }));
  return {
    slug: "unpaid-bills",
    title: REPORTS.unpaid.label,
    subtitle: `As of ${dateOf(new Date(), timezone)}, the oldest first. Patients in a ward pay when they leave.`,
    columns: [
      { label: "Bill" },
      { label: "Date" },
      { label: "Days", numeric: true },
      { label: "Patient" },
      { label: "Phone" },
      { label: "Billed", numeric: true },
      { label: "Paid", numeric: true },
      { label: "To pay", numeric: true },
    ],
    rows: list.map((b) => [
      `No. ${b.number}`,
      b.issue_date,
      b.days,
      `${personName(b)}${b.in_ward ? " (in a ward)" : ""}`,
      b.phone || "-",
      money(b.total, b.currency),
      money(b.paid, b.currency),
      money(b.total - b.paid, b.currency),
    ]),
    totals: CURRENCIES.flatMap((c) => {
      const own = list.filter((b) => b.currency === c);
      if (own.length === 0) return [];
      const sum = (of: (b: (typeof own)[number]) => number) => own.reduce((t, b) => t + of(b), 0);
      return [
        [
          `Total ${c}`,
          "",
          "",
          `${own.length} ${own.length === 1 ? "bill" : "bills"}`,
          "",
          money(
            sum((b) => b.total),
            c,
          ),
          money(
            sum((b) => b.paid),
            c,
          ),
          money(
            sum((b) => b.total - b.paid),
            c,
          ),
        ],
      ];
    }),
  };
}

/** "45 min", "3 h 20 min", "2 days": how long a result took. */
export function tookText(minutes: number | null): string {
  if (minutes === null) return "-";
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 48 * 60) {
    const rest = minutes % 60;
    return `${Math.floor(minutes / 60)} h${rest ? ` ${rest} min` : ""}`;
  }
  return `${Math.round(minutes / 1440)} days`;
}

/** How often each test was asked for, and how long it took. No names and no results. */
export async function labReport(
  db: ClinicDb,
  period: Period,
  timezone: string,
): Promise<ReportTable> {
  const b = bounds(period, timezone);
  const list = rows(await db.rpc("lab_report", { p_from: b.start, p_to: b.end }));
  const sum = (of: (t: (typeof list)[number]) => number) => list.reduce((n, t) => n + of(t), 0);
  return {
    slug: "lab-tests",
    title: REPORTS.lab.label,
    subtitle: `${periodText(period)}. Tests asked for in these days; the time is from asking to the result.`,
    columns: [
      { label: "Test" },
      { label: "Asked for", numeric: true },
      { label: "Results sent", numeric: true },
      { label: "Urgent", numeric: true },
      { label: "Corrected", numeric: true },
      { label: "Usual time", numeric: true },
    ],
    rows: list.map((t) => [
      t.test_name,
      t.asked,
      t.sent,
      t.urgent,
      t.corrected,
      tookText(t.minutes as number | null),
    ]),
    total: [
      "Total",
      sum((t) => t.asked),
      sum((t) => t.sent),
      sum((t) => t.urgent),
      sum((t) => t.corrected),
      "",
    ],
  };
}

const used = (nights: number, of: number) => (of ? `${Math.round((nights / of) * 100)}%` : "-");

/** Who came and left, and how full each ward was. */
export async function wardsReport(db: ClinicDb, period: Period): Promise<ReportTable> {
  const list = rows(await db.rpc("ward_report", { p_from: period.from, p_to: period.to }));
  const sum = (of: (w: (typeof list)[number]) => number) => list.reduce((n, w) => n + of(w), 0);
  return {
    slug: "wards",
    title: REPORTS.wards.label,
    subtitle: `${periodText(period)}. A move to another ward counts as leaving one and coming to the other. The night of today is not over, so it does not count.`,
    columns: [
      { label: "Ward" },
      { label: "Beds", numeric: true },
      { label: "Came", numeric: true },
      { label: "Left", numeric: true },
      { label: "Nights slept", numeric: true },
      { label: "Beds used", numeric: true },
    ],
    rows: list.map((w) => [w.name, w.beds, w.came, w.went, w.nights, used(w.nights, w.bed_nights)]),
    total: [
      "Total",
      sum((w) => w.beds),
      sum((w) => w.came),
      sum((w) => w.went),
      sum((w) => w.nights),
      used(
        sum((w) => w.nights),
        sum((w) => w.bed_nights),
      ),
    ],
  };
}

/** What came in and went out of the pharmacy, and what is left. Never for whom (CLN-01). */
export async function medicinesReport(
  db: ClinicDb,
  period: Period,
  timezone: string,
): Promise<ReportTable> {
  const b = bounds(period, timezone);
  const list = await selectAll((from, to) =>
    db
      .rpc("medicine_report", { p_from: b.start, p_to: b.end })
      .order("name")
      .order("medicine_id")
      .range(from, to),
  );
  const sum = (of: (m: (typeof list)[number]) => number) => list.reduce((n, m) => n + of(m), 0);
  return {
    slug: "medicines",
    title: REPORTS.medicines.label,
    subtitle: `${periodText(period)}. What is in stock is as of now, without what is past its date.`,
    columns: [
      { label: "Medicine" },
      { label: "Came in", numeric: true },
      { label: "Given out", numeric: true },
      { label: "Found by counting", numeric: true },
      { label: "In stock now", numeric: true },
      { label: "Order when", numeric: true },
      { label: "To order" },
    ],
    rows: list.map((m) => [
      `${m.name}, ${m.form.toLowerCase()}`,
      m.came,
      m.given,
      m.difference,
      m.in_stock,
      m.low_at,
      m.in_stock <= m.low_at ? "Yes" : "",
    ]),
    total: ["Total", sum((m) => m.came), sum((m) => m.given), sum((m) => m.difference), "", "", ""],
  };
}
