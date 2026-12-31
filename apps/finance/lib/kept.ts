// Tax the law asks to keep back when a supplier is paid (docs/finance-plan.md, FIN-99).
import { rows, selectAll } from "@corex/product/queries";
import type { State } from "@/components/state";
import { words } from "@/words";
import { billName } from "./doc-state";
import { requirePartPage } from "./part-page";
import { partState } from "./parts";
import type { FinanceDb } from "./supabase";

const W = words.kept;

export type KeptTax = {
  id: string;
  name: string;
  authority: string | null;
  percent: number;
  counts_on: string;
  due_day: number | null;
  active: boolean;
  source: string | null;
};
export const loadKeptTaxes = async (db: FinanceDb): Promise<KeptTax[]> =>
  db
    .from("kept_taxes")
    .select("id, name, authority, percent, counts_on, due_day, active, source")
    .order("active", { ascending: false })
    .order("name")
    .limit(200)
    .then(rows);

/** The taxes a form offers: none when the business does not have this part. */
export async function offeredTaxes(db: FinanceDb): Promise<KeptTax[]> {
  if ((await partState("kept_tax")) !== "on") return [];
  return (await loadKeptTaxes(db)).filter((t) => t.active);
}

export const requireKept = () => requirePartPage("kept_tax");

/** One list of the tax office: a tax, a month and a currency. */
export type KeptGroup = { tax: string; month: string; currency: string };
export const groupHref = (g: KeptGroup, page = "") =>
  `/taxes/kept/${g.tax}${page}?month=${g.month.slice(0, 7)}&currency=${g.currency}`;

export function groupFrom(
  tax: string,
  query: { month?: string | null; currency?: string | null },
): KeptGroup | null {
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(query.month ?? "") ? `${query.month}-01` : null;
  const currency = /^[A-Z]{3}$/.test(query.currency ?? "") ? query.currency : null;
  return month && currency ? { tax, month, currency } : null;
}

export async function loadKeptLines(db: FinanceDb, g: KeptGroup) {
  const next = new Date(`${g.month}T00:00:00Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const lines = await selectAll((from, to) =>
    db
      .from("supplier_taxes")
      .select(
        "id, payment_id, bill_id, contact_id, name, authority, percent, kept_on, currency, on_minor, amount_minor, due_on, paid_id, counterparties(name, tax_number), bills(number), money_entries(entry_date, reference)",
        { count: "exact" },
      )
      .eq("tax_id", g.tax)
      .eq("currency", g.currency)
      .eq("status", "posted")
      .gte("kept_on", g.month)
      .lt("kept_on", next.toISOString().slice(0, 10))
      .order("kept_on")
      .order("id")
      .range(from, to),
  );
  return lines.map((l) => ({
    ...l,
    supplier: l.counterparties.name,
    number: l.counterparties.tax_number,
    bill: billName(l.bills.number),
  }));
}
export type KeptLine = Awaited<ReturnType<typeof loadKeptLines>>[number];

type Look = Parameters<typeof State>[0]["look"];
export function keptState(
  { open, due }: { open: number; due: string | null },
  today: string,
): { look: Look; text: string } {
  if (open === 0) return { look: "done", text: W.states.paid };
  if (due !== null && due < today) return { look: "wrong", text: W.states.late };
  const week = new Date(Date.parse(today) + 7 * 86_400_000).toISOString().slice(0, 10);
  return due !== null && due <= week
    ? { look: "waits", text: W.states.soon }
    : { look: "quiet", text: W.states.open };
}
