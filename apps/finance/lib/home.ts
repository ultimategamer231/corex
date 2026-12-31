import { cache } from "react";
import { rows } from "@corex/product/queries";
import type { BankWork } from "./bank/data";
import { type ClosingWork, loadClosingWork } from "./closing";
import { partState } from "./parts";
import { getSession } from "./session";
import { loadTaxWork, type TaxWork } from "./taxes";

// What the database adds up for the home pages (packages/db/finance/migrations/0009_home.sql).

export type OwnerHome = {
  today: string;
  /** The last months, the newest at the end, in the main currency. */
  months: { month: string; in: number; out: number; have: number }[];
  owed: { total: number; parts: number[] };
  /** What the business owes suppliers, and the bills to pay next. */
  owe: { total: number; late: number };
  next: { id: string; name: string; due_date: string; base: number }[];
  latest: {
    id: string;
    name: string;
    base: number;
    late: number;
    invoices: number;
    invoice: string;
  }[];
};

export type WaitingWork = {
  late: { count: number; base: number };
  drafts: number;
  bills: { late: number; late_base: number; soon: number; soon_base: number };
  bill_drafts: number;
  /** Customers to remind now, emails that did not go out, and what could not be repeated. */
  reminders: number;
  failed: number;
  stuck: number;
  /** Customers who wrote "I have paid", and payment details to confirm. */
  messages: number;
  pay_details: number;
  /** The same for suppliers and employees, and payment runs in each state (F14). */
  payees: number;
  runs: { waiting: number; returned: number; approved: number };
  approves: boolean;
  /** What was kept back from salaries for the tax office and others (F15). */
  payroll_dues: { late: number; late_base: number; soon: number; soon_base: number };
  /** Tax kept back from suppliers, and large expenses that wait for a second person (F16). */
  kept_tax: { late: number; late_base: number; soon: number; soon_base: number };
  expenses: { others: number; mine: number };
  /** Goods to order, orders that should have come, and what came without its bill (F18). */
  stock: { low: number; below: number; late: number; unbilled: number } | null;
  /** Payments of loans that are due (F19). */
  loans: { late: number; late_base: number; soon: number; soon_base: number };
  /** Donor reports that are due, grants whose time is almost over, and their money that is missing. */
  grants: { report: number; late: number; ending: number; short: number };
  /** Hours this person may approve (F17). */
  hours: number;
  payrolls: { id: string; month: string; status: "draft" | "approved"; people: number }[];
  /** Months that are over and still need a rate for foreign money (FIN-63). */
  values: string[];
  /** Money people hold to buy something; `since`: the longest time nothing happened. */
  staff: { people: number; base: number; since: string | null };
  /** The tax return; null in a business that makes none. */
  tax: TaxWork | null;
  /** Days of other Corex systems that are not in the books yet (FIN-90). */
  days: number;
  /** Lines of a bank to match, and cash boxes nobody counted for a while. */
  bank: { id: string; name: string; lines: number }[];
  count: { id: string; name: string; since: string | null }[];
  /** The month to close, what was opened again, and what waits for the Owner (F10). */
  closing: ClosingWork | null;
  /** Phones and computers that ask to work without internet. */
  devices: { id: string; name: string; by: string }[];
  /** Work of devices that could not be booked, and what two people changed (F12). */
  attention: number;
};
/** So many days after the last count, a cash box with new entries is due again. */
const COUNT_AFTER = 7;

export async function loadOwnerHome(): Promise<OwnerHome> {
  const { supabase } = await getSession();
  return rows(await supabase.rpc("owner_home", { p_months: 6 })) as OwnerHome;
}

/** Asked once for each page: the signs in the menu and the lists on the home pages. */
export const loadWaitingWork = cache(async (): Promise<WaitingWork> => {
  const { supabase, member } = await getSession();
  const [work, tax, days, accounts, closing, devices, attention, approves, grants] =
    await Promise.all([
      supabase.rpc("waiting_work").then(rows),
      loadTaxWork(supabase),
      supabase
        .from("day_totals")
        .select("id", { count: "exact", head: true })
        .eq("status", "waiting")
        .then(({ count }) => count ?? 0),
      supabase.rpc("bank_work").order("name").order("account_id").then(rows) as Promise<BankWork[]>,
      loadClosingWork(),
      member.roles.includes("owner") ? supabase.rpc("device_list").then(rows) : [],
      supabase.rpc("attention_count").then(rows),
      supabase.rpc("may_approve").then(rows),
      partState("grants"),
    ]);
  const due = new Date(Date.now() - COUNT_AFTER * 86_400_000).toISOString().slice(0, 10);
  const counted = work as Omit<
    WaitingWork,
    "tax" | "days" | "bank" | "count" | "closing" | "devices" | "attention" | "approves"
  >;
  return {
    ...counted,
    // Nobody is sent to a page that is not there.
    grants: grants === "off" ? { report: 0, late: 0, ending: 0, short: 0 } : counted.grants,
    attention,
    approves,
    closing,
    devices: devices
      .filter((d) => d.state === "asked")
      .map((d) => ({ id: d.id, name: d.name, by: d.asked_name })),
    tax,
    days,
    bank: accounts.flatMap((a) =>
      a.open_lines > 0 ? [{ id: a.account_id, name: a.name, lines: a.open_lines }] : [],
    ),
    count: accounts.flatMap((a) =>
      a.type === "cash" && a.moves && a.last_count !== null && a.last_count < due
        ? [{ id: a.account_id, name: a.name, since: a.last_count }]
        : [],
    ),
  };
});
