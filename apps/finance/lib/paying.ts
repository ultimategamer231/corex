// What the pages about paying read (docs/finance-plan.md, F14).
import { rows, selectAll } from "@corex/product/queries";
import { notFound } from "next/navigation";
import type { State } from "@/components/state";
import { billName } from "./doc-state";
import { partState } from "./parts";
import { type PayFormat, USUAL_FORMAT } from "./pay/format";
import { MANAGER, READERS } from "./roles";
import { memberHas, requireRoles, type Session } from "./session";
import type { FinanceDb } from "./supabase";

export type RunState = "waiting" | "returned" | "approved" | "done" | "stopped";
type Look = Parameters<typeof State>[0]["look"];
export const RUN_LOOK: Record<RunState, Look> = {
  waiting: "waits",
  returned: "wrong",
  approved: "waits",
  done: "done",
  stopped: "quiet",
};
export type ItemState = "open" | "sent" | "paid" | "failed" | "dropped" | "cancelled";
export const ITEM_LOOK: Record<ItemState, Look> = {
  open: "waits",
  sent: "waits",
  paid: "done",
  failed: "wrong",
  dropped: "quiet",
  cancelled: "quiet",
};

export type PayingAccess = Session & {
  /** May prepare and mark: the office, while it is in the package. */
  change: boolean;
  /** It is not in the package any more; what was approved is still finished. */
  only: boolean;
  office: boolean;
  /** May see what single people earn. */
  pay: boolean;
};
export async function requirePaying(): Promise<PayingAccess> {
  const session = await requireRoles(READERS);
  const [state, pay] = await Promise.all([
    partState("paying"),
    session.supabase.rpc("may_read_pay").then(rows),
  ]);
  if (state === "off") notFound();
  const office = memberHas(session.member, MANAGER);
  return { ...session, office, change: office && state === "on", only: state === "read", pay };
}

export async function loadRun(db: FinanceDb, id: string) {
  const run = await db
    .from("payment_runs")
    .select(
      "id, number, account_id, currency, pay_on, note, category_id, state, revision, total_minor, people, approved_alone, accounts(name, type)",
    )
    .eq("id", id)
    .maybeSingle()
    .then(rows);
  if (!run) return null;
  const [steps, items, figures] = await Promise.all([
    db
      .from("payment_run_steps")
      .select("id, step, revision, person, person_id, note, at")
      .eq("run_id", id)
      .order("id")
      .limit(1000)
      .then(rows),
    selectAll((from, to) =>
      db
        .from("payment_run_items")
        .select(
          "id, line_no, contact_id, employee_id, amount_minor, paid_minor, state, settled_on, reference, reason, entry_id, counterparties(name), employees(first_name, last_name), payee_details(kind, company, branch, holder, number), payment_run_lines(id, line_no, amount_minor, kept_tax_id, kept_minor, kept_taxes(name), state, bill_id, payslip_id, bills(number), payslips(payroll_runs(period_month)))",
          { count: "exact" },
        )
        .eq("run_id", id)
        .eq("revision", run.revision)
        .order("line_no")
        .range(from, to),
    ),
    db.rpc("run_figures", { p_ids: [id] }).then(rows),
  ]);
  return {
    ...run,
    state: run.state as RunState,
    steps,
    figures,
    items: items.map((i) => ({
      ...i,
      state: i.state as ItemState,
      name: i.counterparties?.name ?? personName(i.employees),
      lines: i.payment_run_lines.sort((a, b) => a.line_no - b.line_no),
    })),
  };
}
export type Run = NonNullable<Awaited<ReturnType<typeof loadRun>>>;
export type RunItem = Run["items"][number];

const personName = (e: { first_name: string; last_name: string } | null) =>
  e ? `${e.first_name} ${e.last_name}`.trim() : "";

export type Payable = {
  id: string;
  who: string;
  /** The page where payment details are added. */
  whoHref: string;
  open: number;
  ready: "yes" | "waits" | "no";
};
export type PayableBill = Payable & {
  name: string;
  due: string | null;
  total: number;
  tax: number;
  /** The tax that is usually kept back from this supplier, or is kept back in this run. */
  kept: string | null;
};
export type PayableSalary = Payable & {
  month: string;
  payroll: string;
  /** From before salaries were booked with the approval: its payment asks for a category. */
  old: boolean;
};

/** What an account can pay: open bills and approved salaries in its currency that are in no other run. */
export async function loadPayable(
  db: FinanceDb,
  account: { currency: string; type: string },
  /** What is in the run that is being changed. */
  run?: Run,
): Promise<{ bills: PayableBill[]; salaries: PayableSalary[] }> {
  const cash = account.type === "cash";
  const ready = (r: { has_details: boolean | null; details_wait: boolean | null }) =>
    cash || r.has_details ? "yes" : r.details_wait ? "waits" : "no";
  const [bills, salaries, unbooked] = await Promise.all([
    selectAll((from, to) =>
      db
        .from("payable_bills")
        .select("*", { count: "exact" })
        .eq("currency", account.currency)
        .order("due_date")
        .order("contact")
        .order("number")
        .order("id")
        .range(from, to),
    ),
    selectAll((from, to) =>
      db
        .from("payable_salaries")
        .select("*", { count: "exact" })
        .eq("currency", account.currency)
        .order("period_month")
        .order("name")
        .order("id")
        .range(from, to),
    ),
    db
      .from("payroll_runs")
      .select("id")
      .eq("status", "approved")
      .is("booked_on", null)
      .limit(500)
      .then(rows),
  ]);
  const old = new Set(unbooked.map((r) => r.id));
  const found = {
    bills: bills.map((b): PayableBill => ({
      id: b.id ?? "",
      name: billName(b.number),
      who: b.contact ?? "",
      whoHref: `/counterparties/${b.contact_id}?side=supplier`,
      due: b.due_date,
      open: Number(b.open_minor),
      total: Number(b.total_minor),
      tax: Number(b.tax_minor),
      kept: b.kept_tax_id,
      ready: ready(b),
    })),
    salaries: salaries.map((s): PayableSalary => ({
      id: s.id ?? "",
      who: s.name ?? "",
      whoHref: `/payroll/employees/${s.employee_id}`,
      month: s.period_month ?? "",
      payroll: s.payroll_run_id ?? "",
      open: Number(s.net_minor),
      ready: ready(s),
      old: old.has(s.payroll_run_id ?? ""),
    })),
  };
  if (!run || run.currency !== account.currency) return found;
  // Its own bills and salaries stand in the list too: they are held by this run only.
  const held = run.items.flatMap((i) => i.lines.map((l) => ({ ...l, item: i })));
  const billIds = held.flatMap((l) => l.bill_id ?? []);
  const own = billIds.length
    ? await db
        .from("bills")
        .select("id, due_date, total_minor, tax_minor, paid_minor, credited_minor")
        .in("id", billIds.slice(0, 500))
        .limit(500)
        .then(rows)
    : [];
  for (const l of held) {
    const base = { who: l.item.name, ready: "yes" as const };
    if (l.bill_id) {
      const b = own.find((x) => x.id === l.bill_id);
      found.bills.unshift({
        ...base,
        id: l.bill_id,
        name: billName(l.bills?.number ?? null),
        whoHref: `/counterparties/${l.item.contact_id}?side=supplier`,
        due: b?.due_date ?? null,
        open: b ? b.total_minor - b.paid_minor - b.credited_minor : l.amount_minor + l.kept_minor,
        total: b?.total_minor ?? 0,
        tax: b?.tax_minor ?? 0,
        kept: l.kept_tax_id,
      });
    } else if (l.payslip_id)
      found.salaries.unshift({
        ...base,
        id: l.payslip_id,
        whoHref: `/payroll/employees/${l.item.employee_id}`,
        month: l.payslips?.payroll_runs.period_month ?? "",
        payroll: "",
        open: l.amount_minor,
        old: run.category_id !== null,
      });
  }
  return found;
}

/** The columns of the file for one account: the client's own, or the usual ones. */
export async function loadPayFormat(db: FinanceDb, account: string): Promise<PayFormat> {
  const own = await db
    .from("payment_formats")
    .select("kind, separator, with_titles, columns")
    .eq("account_id", account)
    .maybeSingle()
    .then(rows);
  return own
    ? ({
        ...own,
        columns: (own.columns as PayFormat["columns"]).map((c) => ({
          ...c,
          title: c.title ?? "",
          text: c.text ?? "",
        })),
      } as PayFormat)
    : USUAL_FORMAT;
}

/** The open run a bill stands in, or a payroll: for a note on its page. Empty for who may not read runs. */
export async function runHolding(
  db: FinanceDb,
  what: { bill: string } | { payroll: string },
): Promise<{ id: string; number: number } | null> {
  const query = db
    .from("payment_run_lines")
    .select("payment_runs!inner(id, number), payslips(payroll_run_id)")
    .eq("state", "held");
  const found = rows(
    await (
      "bill" in what
        ? query.eq("bill_id", what.bill)
        : db
            .from("payment_run_lines")
            .select("payment_runs!inner(id, number), payslips!inner(payroll_run_id)")
            .eq("state", "held")
            .eq("payslips.payroll_run_id", what.payroll)
    ).limit(1),
  );
  return found[0]?.payment_runs ?? null;
}

export async function loadPayees(db: FinanceDb, who: { contact: string } | { employee: string }) {
  const query = db
    .from("payee_details")
    .select(
      "id, kind, company, branch, holder, number, state, replaces_id, created_by, created_name, created_at, contact_id, employee_id",
    )
    .in("state", ["waiting", "confirmed"]);
  return rows(
    await (
      "contact" in who ? query.eq("contact_id", who.contact) : query.eq("employee_id", who.employee)
    )
      .order("state")
      .limit(2),
  );
}
export type Payee = Awaited<ReturnType<typeof loadPayees>>[number];
