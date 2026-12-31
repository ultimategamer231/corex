// What the pages of selling read, and the states they show.
import { redirect } from "next/navigation";
import { cache } from "react";
import { rows, selectAll } from "@corex/product/queries";
import { words } from "@/words";
import { partState } from "./parts";
import { getSession, requireRoles, type Session } from "./session";
import type { FinanceDb } from "./supabase";
import type { Tax } from "./tax-rates";
import { isReader, RECORDERS } from "./roles";
import { invoiceState, type Look } from "./doc-state";

export { invoiceState, type Look };

const W = words.selling;

/** True for the office, and for staff the Owner lets sell (staff_rights). */
export const maySell = cache(async (): Promise<boolean> => {
  const { supabase } = await getSession();
  return rows(await supabase.rpc("may_sell"));
});
/** For every page and file about selling. The database checks it again. */
export async function requireSelling(): Promise<Session> {
  const session = await requireRoles(RECORDERS);
  if (!(await maySell())) redirect("/");
  return session;
}
/** The same for the pages an outside accountant reads. */
export async function requireSalesReader(): Promise<Session> {
  const session = await getSession();
  return isReader(session.member.roles) ? session : requireSelling();
}

export function quoteState(
  q: { status: string; valid_until: string | null; invoice_id: string | null },
  today: string,
): { look: Look; label: string } {
  if (q.invoice_id) return { look: "done", label: W.quoteState.invoiced };
  if (q.status === "sent")
    return q.valid_until && q.valid_until < today
      ? { look: "quiet", label: W.quoteState.over }
      : { look: "waits", label: W.quoteState.sent };
  if (q.status === "accepted") return { look: "done", label: W.quoteState.accepted };
  return {
    look: "quiet",
    label: q.status === "declined" ? W.quoteState.declined : W.quoteState.draft,
  };
}

export type SellingSettings = {
  tax_rounding: "invoice" | "line";
  prices_with_tax: boolean;
  pay_days: number;
  link_days: number;
  one_person: boolean;
};
export async function loadSellingSettings(db: FinanceDb): Promise<SellingSettings> {
  const settings = (await db
    .from("business")
    .select("tax_rounding, prices_with_tax, pay_days, link_days, one_person")
    .maybeSingle()
    .then(rows)) as SellingSettings | null;
  return settings ?? redirect("/start");
}

export async function loadTaxes(db: FinanceDb): Promise<Tax[]> {
  const taxes = rows(
    await db
      .from("taxes")
      .select("id, name, active, claim_percent, tax_rates(percent, valid_from, name, source)")
      .order("name"),
  );
  return taxes.map(({ tax_rates, claim_percent, ...tax }) => ({
    ...tax,
    claim: String(Number(claim_percent)),
    rates: tax_rates
      .map((r) => ({
        percent: String(Number(r.percent)),
        from: r.valid_from,
        name: r.name,
        source: r.source,
      }))
      .sort((a, b) => b.from.localeCompare(a.from)),
  }));
}
export async function loadItems(db: FinanceDb) {
  return selectAll((from, to) =>
    db
      .from("items")
      .select(
        "id, name, code, note, currency, price_minor, tax_id, account_id, active, tracked, unit, low_at",
      )
      .order("name")
      .order("id")
      .range(from, to),
  );
}
export type Item = Awaited<ReturnType<typeof loadItems>>[number] & {
  /** How many there are, for items that are counted. */
  left?: number;
};

/** The same with how many there are, for whoever may know it (on_hand). */
export async function loadItemsLeft(db: FinanceDb): Promise<Item[]> {
  const items = await loadItems(db);
  if (!items.some((i) => i.tracked) || (await partState("stock")) !== "on") return items;
  const left = await loadOnHand(db);
  return items.map((i) => ({ ...i, left: left.get(i.id) }));
}
/** How many there are of each item that is counted. */
export async function loadOnHand(db: FinanceDb): Promise<Map<string, number>> {
  const list = await selectAll((from, to) => db.rpc("on_hand").order("item_id").range(from, to));
  return new Map(list.map((r) => [r.item_id, Number(r.quantity)]));
}

/** What a customer still has to pay, the oldest first. */
export async function loadOpenInvoices(db: FinanceDb, contact: string) {
  return selectAll((from, to) =>
    db
      .from("open_invoices")
      .select("id, number, prefix, series, old_number, currency, due_date, open_minor")
      .eq("contact_id", contact)
      .order("due_date")
      .order("number")
      .order("id")
      .range(from, to),
  );
}

/** Money and goods a customer got back and has not used yet. */
export async function loadCredits(db: FinanceDb, contact: string) {
  const credits = await selectAll((from, to) =>
    db
      .from("customer_credits")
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
