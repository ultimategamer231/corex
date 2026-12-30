import { cache } from "react";
import { rows } from "@corex/product/queries";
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
  payrolls: { id: string; month: string; status: "draft" | "approved"; people: number }[];
  /** Months that are over and still need a rate for foreign money (FIN-63). */
  values: string[];
  /** Money people hold to buy something; `since`: the longest time nothing happened. */
  staff: { people: number; base: number; since: string | null };
  /** The tax return; null in a business that makes none. */
  tax: TaxWork | null;
  /** Days of other Corex systems that are not in the books yet (FIN-90). */
  days: number;
};

export async function loadOwnerHome(): Promise<OwnerHome> {
  const { supabase } = await getSession();
  return rows(await supabase.rpc("owner_home", { p_months: 6 })) as OwnerHome;
}

/** Asked once for each page: the signs in the menu and the lists on the home pages. */
export const loadWaitingWork = cache(async (): Promise<WaitingWork> => {
  const { supabase } = await getSession();
  const [work, tax, days] = await Promise.all([
    supabase.rpc("waiting_work").then(rows),
    loadTaxWork(supabase),
    supabase
      .from("day_totals")
      .select("id", { count: "exact", head: true })
      .eq("status", "waiting")
      .then(({ count }) => count ?? 0),
  ]);
  return { ...(work as Omit<WaitingWork, "tax" | "days">), tax, days };
});
