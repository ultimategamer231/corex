// Pledges and expenses (docs/church-plan.md, C5): the words and sums around them.
// Used in the browser too.
import type { ReportTable } from "@corex/product/report-table";
import { shortDay } from "./door";
import { METHOD, methodWord } from "./giving";
import type { Database } from "./supabase";

type Functions = Database["church"]["Functions"];
type Row<F extends keyof Functions> = Functions[F]["Returns"] extends (infer R)[] ? R : never;
/** The generated types do not know which columns of a function can be empty. */
type Empty<T, K extends keyof T> = Omit<T, K> & { [P in K]: T[P] | null };

export type CampaignRow = Empty<Row<"campaign_list">, "ends_on" | "finished_on" | "currency">;
export type Pledge = Empty<Row<"pledge_list">, "last_payment">;
export type Expense = Empty<
  Row<"expense_list">,
  | "detail"
  | "department"
  | "needed_on"
  | "decided_by"
  | "decided_at"
  | "paid_minor"
  | "paid_on"
  | "paid_by"
  | "method"
  | "reference"
  | "reason"
  | "cancelled_on"
  | "cancelled_by"
>;

export type Campaign = Pick<
  CampaignRow,
  "id" | "branch_id" | "name" | "type_id" | "type" | "starts_on" | "ends_on" | "finished_on"
> & {
  people: number;
  totals: { currency: string; promised: number; paid: number; left: number }[];
};

/** One campaign from its rows, one for each currency. */
export function campaigns(list: CampaignRow[]): Campaign[] {
  const found = new Map<string, Campaign>();
  for (const { currency, promised, paid, left_minor, ...c } of list) {
    const campaign = found.get(c.id) ?? { ...c, totals: [] };
    if (currency) campaign.totals.push({ currency, promised, paid, left: left_minor });
    found.set(c.id, campaign);
  }
  return [...found.values()];
}

/** How much of what was promised is there, in whole percent. 100 only when nothing is left. */
export function percent(promised: number, left: number): number {
  if (promised <= 0) return 0;
  return Math.floor(((promised - left) / promised) * 100);
}

/** How the church pays. */
export const PAID_WITH = { cash: "Cash", ...METHOD } as const;

export type Tone = "neutral" | "brand" | "warning" | "info" | "danger";

/** The state of an expense as the person who looks at it should read it. */
export function expenseState(
  e: Pick<Expense, "status" | "mine">,
  who: { approver: boolean; treasurer: boolean },
): { label: string; tone: Tone } {
  switch (e.status) {
    case "waiting":
      return who.approver && !e.mine
        ? { label: "Waiting for you", tone: "warning" }
        : { label: "Waiting for approval", tone: "warning" };
    case "approved":
      return { label: who.treasurer ? "Approved, to pay" : "Approved", tone: "info" };
    case "paid":
      return { label: "Paid", tone: "brand" };
    case "refused":
      return { label: "Refused", tone: "danger" };
    case "cancelled":
      return { label: "Cancelled", tone: "neutral" };
    default:
      return { label: "Taken back", tone: "neutral" };
  }
}

/** The day an expense is listed under: when it was paid, or asked for. */
export const expenseDay = (e: Pick<Expense, "paid_on" | "asked_on">) => e.paid_on ?? e.asked_on;

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** The month of the address, never a later one than today's. */
export function monthFrom(value: string | undefined, today: string): string {
  const now = today.slice(0, 7);
  return value && MONTH.test(value) && value < now ? value : now;
}

export function monthDays(month: string): { from: string; until: string } {
  const [year, number] = month.split("-").map(Number) as [number, number];
  return {
    from: `${month}-01`,
    until: new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10),
  };
}

export function moveMonth(month: string, by: number): string {
  const [year, number] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
}

/** "December 2026" */
export const monthTitle = (month: string) =>
  new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${month}-01`),
  );

/** The month as a list for Excel, with the same words as the screen. */
export function expenseTable(list: Expense[], month: string): ReportTable {
  return {
    slug: `expenses-${month}`,
    title: "Expenses",
    subtitle: monthTitle(month),
    columns: [
      { label: "What for" },
      { label: "Department" },
      { label: "Paid from" },
      { label: "Asked by" },
      { label: "Asked on" },
      { label: "Status" },
      { label: "Approved or refused by" },
      { label: "Asked for", numeric: true },
      { label: "Paid", numeric: true },
      { label: "Paid on" },
      { label: "How" },
      { label: "Number" },
      { label: "Reason" },
    ],
    rows: list.map((e) => [
      e.what,
      e.department ?? "",
      e.type,
      e.asked_by,
      e.asked_on,
      expenseState(e, { approver: false, treasurer: false }).label,
      e.decided_by ?? "",
      { minor: e.amount_minor, currency: e.currency },
      e.paid_minor === null ? "" : { minor: e.paid_minor, currency: e.currency },
      e.paid_on ?? "",
      e.method ? methodWord(e.method) : "",
      e.reference ?? "",
      e.reason ?? "",
    ]),
  };
}

/** "until 31 Jan 2027", "finished 3 Dec 2026" */
export function campaignTime(c: Pick<Campaign, "ends_on" | "finished_on">): string | null {
  const year = (day: string) => `${shortDay(day)} ${day.slice(0, 4)}`;
  if (c.finished_on) return `finished ${year(c.finished_on)}`;
  return c.ends_on ? `until ${year(c.ends_on)}` : null;
}
