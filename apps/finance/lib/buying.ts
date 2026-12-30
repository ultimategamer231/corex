// What the pages about bills read, and the states they show.
import { redirect } from "next/navigation";
import { cache } from "react";
import { rows, selectAll } from "@corex/product/queries";
import { words } from "@/words";
import { RECORDERS } from "./roles";
import type { Look } from "./selling";
import { getSession, requireRoles, type Session } from "./session";
import type { FinanceDb } from "./supabase";

const W = words.buying;

/** True for the office, and for staff the Owner lets write down bills (staff_rights). */
export const mayBuy = cache(async (): Promise<boolean> => {
  const { supabase } = await getSession();
  return rows(await supabase.rpc("may_buy"));
});
/** For every page about bills. The database checks it again. */
export async function requireBuying(): Promise<Session> {
  const session = await requireRoles(RECORDERS);
  if (!(await mayBuy())) redirect("/");
  return session;
}

export type BillStatus = Exclude<keyof typeof W.state, "late">;
export function billState(status: string, late: boolean): { look: Look; label: string } {
  if (late) return { look: "wrong", label: W.state.late };
  const look: Record<string, Look> = { paid: "done", booked: "waits", partially_paid: "waits" };
  return { look: look[status] ?? "quiet", label: W.state[status as BillStatus] };
}
export const waitsForMoney = (status: string) => status === "booked" || status === "partially_paid";

/** What a bill is called in a list: the number of the supplier, or that it has none. */
export const billName = (number: string | null) => number ?? W.noNumber;

export async function loadBill(db: FinanceDb, id: string) {
  const bill = await db
    .from("bills")
    .select(
      "id, contact_id, number, status, bill_date, booked_on, due_date, currency, notes, tax_included, goods_bill_id, total_minor, tax_minor, paid_minor, credited_minor, starting_id, revision, void_reason, counterparties(name), bill_lines(id, line_no, item_id, description, note, quantity, unit_price_minor, discount_percent, amount_minor, tax_minor, tax_typed, claim_percent, cost_tax_minor, tax_id, tax_name, tax_percent, account_id, chart_accounts(name)), bill_files(file_id)",
    )
    .eq("id", id)
    .maybeSingle()
    .then(rows);
  if (!bill) return null;
  return {
    ...bill,
    supplier: bill.counterparties?.name ?? "",
    lines: bill.bill_lines.sort((a, b) => a.line_no - b.line_no),
    open: waitsForMoney(bill.status) ? bill.total_minor - bill.paid_minor - bill.credited_minor : 0,
  };
}
export type Bill = NonNullable<Awaited<ReturnType<typeof loadBill>>>;

/**
 * A bill that may be the same one: the same supplier and amount, five days apart at most
 * (FIN-24). The database asks the same question before it books (similar_bill).
 */
export async function similarBill(
  db: FinanceDb,
  bill: Pick<Bill, "id" | "contact_id" | "currency" | "total_minor">,
  day: string,
) {
  const near = (days: number) =>
    new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
  return db
    .from("bills")
    .select("id, number, bill_date, total_minor, currency")
    .eq("contact_id", bill.contact_id)
    .eq("currency", bill.currency)
    .eq("total_minor", bill.total_minor)
    .neq("id", bill.id)
    .neq("status", "void")
    .gte("bill_date", near(-5))
    .lte("bill_date", near(5))
    .order("bill_date")
    .order("id")
    .limit(1)
    .maybeSingle()
    .then(rows);
}

/** What the business still has to pay a supplier, the oldest first. */
export async function loadOpenBills(db: FinanceDb, contact: string) {
  return selectAll((from, to) =>
    db
      .from("open_bills")
      .select("id, number, currency, due_date, open_minor")
      .eq("contact_id", contact)
      .order("due_date")
      .order("bill_date")
      .order("id")
      .range(from, to),
  );
}

/** Money paid ahead and goods sent back that were not used for a bill yet. */
export async function loadSupplierCredits(db: FinanceDb, contact: string) {
  const credits = await selectAll((from, to) =>
    db
      .from("supplier_credits")
      .select("id, source, since, currency, amount_minor, used_minor")
      .eq("contact_id", contact)
      .eq("status", "posted")
      .order("since")
      .order("id")
      .range(from, to),
  );
  return credits
    .map(({ amount_minor, used_minor, ...c }) => ({ ...c, left: amount_minor - used_minor }))
    .filter((c) => c.left > 0);
}

/** What a line of a bill can count as: a cost, or for the office also something it keeps. */
export async function loadBuyingCategories(db: FinanceDb, office: boolean, keep: string[] = []) {
  const all = rows(
    await db
      .from("chart_accounts")
      .select("id, name, type, section, key, everyday, active")
      .in("type", ["cost", "asset"])
      .order("name"),
  );
  const fits = all.filter(
    (c) =>
      keep.includes(c.id) ||
      (c.active &&
        (c.type === "cost" ||
          (["stock", "keep", "other"].includes(c.section) && c.key !== "value_lost_so_far")) &&
        (office || c.everyday)),
  );
  // What is chosen every day stands first, the rest of the chart after it.
  return fits
    .sort((a, b) => Number(b.everyday) - Number(a.everyday))
    .map(({ id, name }) => ({ id, name }));
}
