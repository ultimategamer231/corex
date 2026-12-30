import type { Cell, Period, ReportTable } from "@corex/product/report-table";
import { rows, selectAll } from "@corex/product/queries";
import { words } from "@/words";
import { getShow } from "./business";
import type { FinanceDb } from "./supabase";

const W = words.contacts;
export type ContactKind = keyof typeof W.kinds;
export type Side = "customer" | "supplier";

export async function loadContact(db: FinanceDb, id: string) {
  const contact = await db
    .from("counterparties")
    .select("id, name, type, phone, email, address, tax_number, note, active, remind")
    .eq("id", id)
    .maybeSingle()
    .then(rows);
  return contact && { ...contact, type: contact.type as ContactKind };
}
export type Contact = NonNullable<Awaited<ReturnType<typeof loadContact>>>;

/** What is open for each of these customers, or with these suppliers, in each currency. */
export async function openFor(db: FinanceDb, ids: string[], side: Side = "customer") {
  const open = new Map<string, Map<string, { minor: number; count: number }>>();
  if (ids.length === 0) return open;
  const invoices = await selectAll((from, to) =>
    db
      .from(side === "customer" ? "open_invoices" : "open_bills")
      .select("id, contact_id, currency, open_minor")
      .in("contact_id", ids)
      .order("id")
      .range(from, to),
  );
  for (const i of invoices) {
    if (!i.contact_id || !i.currency) continue;
    const mine = open.get(i.contact_id) ?? new Map<string, { minor: number; count: number }>();
    const so = mine.get(i.currency) ?? { minor: 0, count: 0 };
    mine.set(i.currency, { minor: so.minor + Number(i.open_minor), count: so.count + 1 });
    open.set(i.contact_id, mine);
  }
  return open;
}

/** Everything one customer or supplier was billed and paid, one table for each currency (FIN-29). */
export async function contactStatements(
  db: FinanceDb,
  contact: { id: string; name: string },
  side: Side,
  period: Period,
): Promise<{ currency: string; table: ReportTable }[]> {
  const show = await getShow();
  const lines = await selectAll((from, to) =>
    db
      .rpc("contact_statement", {
        p_contact_id: contact.id,
        p_from: period.from,
        p_to: period.to,
        p_side: side,
      })
      .order("currency")
      .order("line")
      .range(from, to),
  );
  return [...new Set(lines.map((l) => l.currency))].map((currency) => {
    const all = lines.filter((l) => l.currency === currency);
    const money = (minor: number): Cell => (minor ? { minor, currency } : "");
    return {
      currency,
      table: {
        slug: `${side === "customer" ? "statement" : "supplier"}-${contact.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${currency.toLowerCase()}`,
        title: W.statementOf(contact.name, currency),
        subtitle: W.statementAbout(show.day(period.from), show.day(period.to)),
        columns: [
          { label: W.day },
          { label: W.what },
          { label: side === "customer" ? W.invoiced : W.billed, numeric: true },
          { label: W.paid, numeric: true },
          { label: W.open, numeric: true },
        ],
        rows: all.map((l) =>
          l.line === 0
            ? ["", W.before, "", "", { minor: Number(l.open), currency }]
            : [
                l.entry_date,
                l.what,
                money(Number(l.charged)),
                money(Number(l.paid)),
                { minor: Number(l.open), currency },
              ],
        ),
        total: ["", W.now, "", "", { minor: Number(all.at(-1)?.open ?? 0), currency }],
      } satisfies ReportTable,
    };
  });
}
