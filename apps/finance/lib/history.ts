// The activity log in words: what each step was about, and what was different after it.
import { isUuid } from "@corex/product/ids";
import { words } from "@/words";
import { timeText } from "./hours";
import { fullName, invoiceName } from "./invoice-name";
import { ROLE_LABEL, type Role } from "./roles";
import type { Show } from "./show";

const W = words.history;
const S = W.subjects;
export type Area = keyof typeof W.areas;
export const AREAS = Object.keys(W.areas) as Area[];
export const isArea = (value: string | undefined): value is Area =>
  AREAS.some((area) => area === value);

/** A row of a table as the activity log keeps it: whatever that table had then. */
type Kept = Record<string, unknown>;
export type HistoryRow = {
  action: string;
  table_name: string;
  record_id: string | null;
  before: unknown;
  after: unknown;
  reason: string | null;
};
export type Told = {
  step: string;
  /** Something was cancelled, removed or stopped. */
  wrong: boolean;
  what: string;
  href: string | null;
  changes: { label: string; from: string; to: string }[];
  reason: string | null;
};

const kept = (value: unknown): Kept | null =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Kept) : null;
const text = (row: Kept, key: string): string => {
  const value = row[key];
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
};

const feature = (id: string) =>
  id in words.package.parts ? words.package.parts[id as keyof typeof words.package.parts].name : id;

/** What a step is about, and where it is found. */
function subject(
  table: string,
  r: Kept,
  show: Show,
  id: string,
  main: string,
): [string, string | null] {
  const money = (key: string) => show.money(text(r, key) || "0", text(r, "currency") || main);
  const day = (key: string) => (text(r, key) ? show.day(text(r, key)) : "");
  const numbered = (prefix: string) =>
    r.number === null || r.number === undefined
      ? null
      : fullName(text(r, "prefix") || prefix, Number(r.number));
  const at = (path: string) => (isUuid(id) ? `${path}/${id}` : null);
  switch (table) {
    case "money_entries": {
      const kind = r.kind === "in" ? S.in : r.kind === "out" ? S.out : S.transfer;
      return [kind(money("amount_minor")), at("/transactions")];
    }
    case "expense_requests":
      return [
        S.expense(text(r, "memo"), money("amount_minor")),
        r.state === "approved" ? null : at("/transactions/waiting"),
      ];
    case "kept_taxes":
      return [S.keptTax(text(r, "name")), "/settings/kept-tax"];
    case "supplier_taxes":
      return [
        S.supplierTax(text(r, "name"), money("amount_minor")),
        isUuid(text(r, "payment_id")) ? `/bills/payments/${text(r, "payment_id")}` : null,
      ];
    case "cost_spreads":
      return [S.spread(text(r, "name")), at("/costs")];
    case "branches":
      return [
        r.kind === "department" ? S.department(text(r, "name")) : S.branch(text(r, "name")),
        "/settings/branches",
      ];
    case "projects":
      return r.kind === "shared"
        ? [S.sharedCost(text(r, "name")), at("/projects/shared")]
        : [S.project(text(r, "name")), at("/projects")];
    case "project_shares":
      return [
        S.sharedKey(day("valid_from")),
        isUuid(text(r, "project_id")) ? `/projects/shared/${text(r, "project_id")}` : null,
      ];
    case "grants":
      return [
        r.kind === "gift" ? S.gift(text(r, "name")) : S.grant(text(r, "name")),
        at("/grants"),
      ];
    case "grant_lines":
    case "grant_rates":
      return [
        table === "grant_lines" ? S.grantLine(text(r, "name")) : S.grantRate(day("valid_from")),
        isUuid(text(r, "grant_id")) ? `/grants/${text(r, "grant_id")}` : null,
      ];
    case "purpose_uses":
      return [S.purposeUse(money("base_minor")), "/grants/money"];
    case "project_plans":
      return [
        S.projectPlan,
        isUuid(text(r, "project_id")) ? `/projects/${text(r, "project_id")}` : null,
      ];
    case "place_changes": {
      const page = { invoice: "/invoices", bill: "/bills", money: "/transactions" }[
        text(r, "kind")
      ];
      const document = text(r, "document_id");
      return [S.place, page && isUuid(document) ? `${page}/${document}` : null];
    }
    case "hours":
      return [S.hours(timeText(Number(r.minutes ?? 0)), day("worked_on")), at("/hours")];
    case "budget_amounts": {
      const account = text(r, "account_id");
      return [
        S.budget(show.month(text(r, "month")), money("amount_minor")),
        isUuid(account) ? `/budgets/${account}?year=${text(r, "month").slice(0, 7)}` : null,
      ];
    }
    case "expected_items":
      return [S.expected(text(r, "name"), money("amount_minor")), "/forecast"];
    case "hand_entries":
      return [r.kind === "year_end" ? S.yearEnd : S.hand, at("/journal/by-hand")];
    case "starting_balances":
      return [S.starting, null];
    case "cash_counts":
      return [S.count(day("day")), null];
    case "accounts":
      return [S.account(text(r, "name")), at("/accounts")];
    case "statements":
      return [S.statement, null];
    case "bank_reports":
      return [S.bankReport(day("up_to")), null];
    case "bank_matches":
    case "bank_starts":
      return [
        table === "bank_starts" ? S.bankStart : S.bankLine,
        isUuid(text(r, "account_id")) ? `/accounts/${text(r, "account_id")}` : null,
      ];
    case "bank_rules":
      return [S.bankRule(text(r, "contains")), null];
    case "day_totals":
      return [S.dayTotal(day("day")), null];
    case "files": {
      const owner = text(r, "owner_id");
      const page = { money_entries: "/transactions", bills: "/bills" }[text(r, "owner_table")];
      return [S.photo, page && isUuid(owner) ? `${page}/${owner}` : null];
    }
    case "categories":
      return [S.category(text(r, "name")), null];
    case "document_links":
      return [S.link, null];
    case "messages":
      return [S.message(text(r, "to_address") || S.noAddress), null];
    case "tax_setup":
      return [S.taxSetup, null];
    case "tax_due_rules":
      return [S.taxDue, null];
    case "tax_office_marks":
      return [
        S.taxMark(text(r, "number")),
        isUuid(text(r, "invoice_id")) ? `/invoices/${text(r, "invoice_id")}` : null,
      ];
    case "payslips":
      return [
        S.payslip,
        isUuid(text(r, "payroll_run_id")) ? `/payroll/runs/${text(r, "payroll_run_id")}` : null,
      ];
    case "employee_components":
      return [
        S.salaryPart,
        isUuid(text(r, "employee_id")) ? `/payroll/employees/${text(r, "employee_id")}` : null,
      ];
    case "day_accounts":
      return [S.shopAccount, null];
    case "currencies":
      return [S.currency(text(r, "code")), null];
    case "connections":
      return [S.connection, null];
    case "chart_accounts":
      return [S.chart(text(r, "name")), null];
    case "exchange_rates":
      return [S.rate(text(r, "from_currency"), text(r, "to_currency"), day("date")), null];
    case "sales_invoices":
      return [
        r.number || r.old_number
          ? S.invoice(
              invoiceName({
                number: Number(r.number ?? 0),
                prefix: text(r, "prefix") || null,
                series: text(r, "series") || null,
                old_number: text(r, "old_number") || null,
              }),
            )
          : S.invoiceDraft,
        at("/invoices"),
      ];
    case "credit_notes":
      return [S.creditNote(numbered("CN-") ?? ""), at("/invoices/credit-notes")];
    case "quotes": {
      const name = numbered("QUO-");
      return [name ? S.quote(name) : S.quoteDraft, at("/invoices/quotes")];
    }
    case "sales_payments":
      return [
        S.payment(
          r.receipt_number ? fullName(text(r, "prefix") || "REC-", Number(r.receipt_number)) : "",
        ).trim(),
        at("/invoices/payments"),
      ];
    case "refunds":
      return [S.refund, null];
    case "items":
      return [S.item(text(r, "name")), null];
    case "bills":
      return [r.number ? S.bill(text(r, "number")) : S.billNoName, at("/bills")];
    case "purchase_orders": {
      const name = numbered("PO-");
      return [name ? S.order(name) : S.orderDraft, at("/stock/orders")];
    }
    case "deliveries":
      return [S.delivery(day("came_on")), at("/stock/deliveries")];
    case "stock_counts":
      return [S.stockCount(day("counted_on")), at("/stock/counts")];
    case "stock_changes": {
      const kinds: Record<string, string> = words.stock.changes.kindsShort;
      return [S.stockChange(kinds[text(r, "kind")] ?? "", day("changed_on")), at("/stock/changes")];
    }
    case "things":
      return [S.thing(text(r, "name")), at("/owned")];
    case "loans":
      return [S.loan(text(r, "name")), at("/loans")];
    case "supplier_notes":
      return [S.supplierNote, isUuid(text(r, "bill_id")) ? `/bills/${text(r, "bill_id")}` : null];
    case "supplier_payments":
      return [S.supplierPayment, at("/bills/payments")];
    case "supplier_refunds":
      return [S.supplierRefund, null];
    case "counterparties":
      return [S.contact(text(r, "name")), at("/counterparties")];
    case "repeating":
      return [r.kind === "bill" ? S.repeatingBill : S.repeatingInvoice, null];
    case "tax_returns":
      return [S.taxReturn(day("from_date"), day("to_date")), at("/taxes")];
    case "tax_payments":
      return [S.taxPayment, isUuid(text(r, "return_id")) ? `/taxes/${text(r, "return_id")}` : null];
    case "taxes":
      return [S.tax(text(r, "name")), null];
    case "tax_rates":
      return [S.taxRate(text(r, "name"), day("valid_from")), null];
    case "employees":
      return [
        S.employee(`${text(r, "first_name")} ${text(r, "last_name")}`),
        at("/payroll/employees"),
      ];
    case "pay_components":
      return [S.payPart(text(r, "name")), null];
    case "payroll_runs":
      return [S.payroll(show.month(text(r, "period_month"))), at("/payroll/runs")];
    case "pay_rules":
      return [S.payRule(text(r, "name")), at("/payroll/rules")];
    case "pay_rule_versions":
      return [
        S.payRate(show.month(text(r, "valid_from"))),
        isUuid(text(r, "rule_id")) ? `/payroll/rules/${text(r, "rule_id")}` : null,
      ];
    case "pay_rule_exceptions":
    case "pay_openings":
      return [
        table === "pay_openings" ? S.paySoFar : S.payRuleFor,
        isUuid(text(r, "employee_id")) ? `/payroll/employees/${text(r, "employee_id")}` : null,
      ];
    case "pay_changes":
      return [S.payChange(text(r, "name"), show.month(text(r, "month"))), null];
    case "staff_loans":
      return [S.staffLoan(money("amount_minor")), at("/payroll/advances")];
    case "staff_loan_steps":
      return [
        S.staffLoanBack,
        isUuid(text(r, "loan_id")) ? `/payroll/advances/${text(r, "loan_id")}` : null,
      ];
    case "payroll_dues":
      return [
        S.payrollDue(text(r, "name")),
        r.kind === "net" ? `/payroll/runs/${text(r, "run_id")}` : at("/payroll/due"),
      ];
    case "payroll_due_payments":
      return [
        S.payrollDuePaid,
        isUuid(text(r, "due_id")) ? `/payroll/due/${text(r, "due_id")}` : null,
      ];
    case "months":
      return [S.month(show.month(text(r, "month"))), `/closing/${text(r, "month").slice(0, 7)}`];
    case "business_years":
      return [S.year(text(r, "name")), "/closing"];
    case "month_requests":
    case "month_openings":
      return [S.request(show.month(text(r, "month"))), `/closing/${text(r, "month").slice(0, 7)}`];
    case "exports": {
      const format = { pdf: "PDF", csv: "CSV" }[text(r, "format")] ?? "Excel";
      return [
        r.from_date && r.to_date && r.from_date !== r.to_date
          ? S.fileDays(text(r, "what"), format, day("from_date"), day("to_date"))
          : S.file(text(r, "what"), format),
        null,
      ];
    }
    case "settings":
      return [S.settings, null];
    case "business":
      return [S.rules, null];
    case "memberships": {
      const role = text(r, "role");
      return [S.person(text(r, "display_name"), ROLE_LABEL[role as Role] ?? role), null];
    }
    case "staff_rights":
      return [S.rights, null];
    case "readers":
      return [S.reader, null];
    case "package":
      return [S.package, null];
    case "features":
      return [S.feature(feature(id)), null];
    case "document_look":
      return [S.look, null];
    case "payment_runs":
      return [S.paymentRun(text(r, "number")), at("/paying")];
    case "payee_details": {
      const contact = text(r, "contact_id");
      return [
        S.payee(text(r, "holder")),
        isUuid(contact)
          ? `/counterparties/${contact}?side=supplier`
          : `/payroll/employees/${text(r, "employee_id")}`,
      ];
    }
    case "payment_formats":
      return [S.payFormat, "/settings/paying"];
    case "payment_connections":
      return [S.payConnection, null];
    case "pay_details":
      return [S.payDetail(text(r, "company") || text(r, "holder")), null];
    case "reminder_steps":
      return [S.reminder, null];
    case "device_rules":
      return [S.deviceRules, null];
    case "devices":
      return [S.device(text(r, "name")), null];
    case "day_shops":
      return [S.shop(text(r, "name")), null];
    default:
      return [table, null];
  }
}

/** The step in one word. A change of the state says more than "changed". */
function stepOf(row: HistoryRow, before: Kept | null, after: Kept | null): keyof typeof W.steps {
  const t = row.table_name;
  if (row.action === "create") {
    if (t === "exports") return "takenOut";
    if (t === "tax_returns") return "filed";
    if (t === "cash_counts") return "counted";
    if (t === "month_requests") return "asked";
    if (t === "month_openings") return "opened";
    if (t === "expense_requests") return "asked";
    if (t === "place_changes") return "update";
    return "create";
  }
  if (row.action !== "update" || !before || !after) return row.action as keyof typeof W.steps;
  const became = (key: string, value: string) => after[key] === value && before[key] !== value;
  if (t === "memberships")
    return became("status", "suspended")
      ? "stopped"
      : became("status", "active")
        ? "restored"
        : "update";
  if (before.status === "draft" && after.status !== "draft")
    return t === "bills" ? "booked" : "sent";
  if (became("status", "paid")) return "paid";
  if (became("status", "accepted")) return "accepted";
  if (became("status", "declined") || became("state", "declined")) return "declined";
  if (became("state", "closed")) return "closed";
  if (before.state === "closed" && after.state === "open") return "opened";
  if (became("state", "booked")) return "booked";
  if (became("state", "confirmed")) return "confirmed";
  if (became("state", "cancelled") || became("state", "withdrawn")) return "void";
  if (t === "expense_requests" && became("state", "approved")) return "approve";
  if (t === "hours" && became("state", "approved")) return "approve";
  if (t === "hours" && became("state", "sent_back")) return "returned";
  if (t === "purpose_uses" && became("state", "back")) return "finished";
  if ((t === "projects" || t === "grants") && became("state", "done")) return "finished";
  if ((t === "projects" || t === "grants") && before.state === "done" && after.state === "open")
    return "opened";
  if (t === "cost_spreads") {
    if (became("state", "stopped")) return "stopped";
    if (became("state", "undone")) return "takenBack";
    if (became("state", "done")) return "finished";
  }
  if (t === "expected_items" && before.active === true && after.active === false) return "delete";
  if (t === "supplier_taxes" && !before.paid_id && after.paid_id) return "paid";
  if (t === "payee_details" && became("state", "removed")) return "delete";
  if (t === "payment_runs") {
    if (became("state", "approved")) return "approve";
    if (became("state", "returned")) return "returned";
    if (became("state", "done")) return "finished";
    if (became("state", "stopped")) return "stopped";
  }
  if (!before.taken_back_at && after.taken_back_at) return "takenBack";
  if (t === "document_links" && !before.closed_at && after.closed_at) return "closed";
  if (t === "devices" && !before.blocked_at && after.blocked_at) return "closed";
  return "update";
}
const BAD = new Set<string>(["void", "delete", "declined", "stopped", "takenBack"]);

/** Only fields people know by a name, and never one that was only filled in by the step itself. */
function changesOf(
  before: Kept | null,
  after: Kept | null,
  show: Show,
  main: string,
): Told["changes"] {
  if (!before || !after) return [];
  const value = (row: Kept, key: string): string => {
    const v = row[key];
    if (v === null || v === undefined || v === "") return W.nothing;
    if (typeof v === "boolean") return v ? W.yes : W.no;
    if (key.endsWith("_minor"))
      return show.money(String(v as number), text(row, "currency") || main);
    if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) return show.day(v);
    if (typeof v === "string" || typeof v === "number") return String(v).slice(0, 120);
    return "";
  };
  return Object.entries(W.fields).flatMap(([key, label]) => {
    if (!(key in after) || JSON.stringify(before[key]) === JSON.stringify(after[key])) return [];
    const [from, to] = [value(before, key), value(after, key)];
    return from === to ? [] : [{ label, from, to }];
  });
}

/** `main`: the main currency, for amounts of tables that keep no other. */
export function tell(row: HistoryRow, show: Show, main: string): Told {
  const [before, after] = [kept(row.before), kept(row.after)];
  const step = stepOf(row, before, after);
  if (row.action === "login")
    return { step: W.steps.login, wrong: false, what: "", href: null, changes: [], reason: null };
  const [what, href] = subject(
    row.table_name,
    after ?? before ?? {},
    show,
    row.record_id ?? "",
    main,
  );
  return {
    step: W.steps[step],
    wrong: BAD.has(step),
    what,
    // What was removed has no page any more.
    href: row.action === "delete" ? null : href,
    changes: step === "sent" || step === "booked" ? [] : changesOf(before, after, show, main),
    reason: row.reason ?? (row.action === "create" && after ? text(after, "reason") || null : null),
  };
}
