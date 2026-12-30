import type { Period } from "@corex/product/report-table";
import { rows, selectAll } from "@corex/product/queries";
import { words } from "@/words";
import { getShow } from "./business";
import { fileName, money, type Sheet, some } from "./report/sheet";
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

/** Everything one customer or supplier was billed and paid, one sheet for each currency (FIN-29). */
export async function contactStatements(
  db: FinanceDb,
  contact: { id: string; name: string },
  side: Side,
  period: Period,
): Promise<{ currency: string; sheet: Sheet }[]> {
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
    const sum = (key: "charged" | "paid") => all.reduce((s, l) => s + Number(l[key]), 0);
    const sheet: Sheet = {
      slug: fileName(
        `${side === "customer" ? "statement" : "supplier"} ${contact.name} ${currency}`,
      ),
      title: W.statementOf(contact.name, currency),
      when: W.statementAbout(show.day(period.from), show.day(period.to)),
      how: words.reports.inCurrency(currency),
      currency,
      columns: [
        { label: W.day, kind: "day" },
        { label: W.what, kind: "text" },
        { label: side === "customer" ? W.invoiced : W.billed, kind: "money", wide: true },
        { label: W.paid, kind: "money", wide: true },
        { label: W.open, kind: "money" },
      ],
      oneOnPhone: [2, 3],
      rows: all.map((l) =>
        l.line === 0
          ? {
              look: "sum",
              cells: [{ day: period.from }, W.before, null, null, money(Number(l.open))],
            }
          : {
              look: "line",
              cells: [
                { day: l.entry_date },
                l.source_kind === "money" ? W.payment(l.what) : l.what,
                some(Number(l.charged)),
                some(Number(l.paid)),
                money(Number(l.open)),
              ],
            },
      ),
      foot: [
        {
          look: "result",
          cells: [
            { day: period.to },
            W.now,
            some(sum("charged")),
            some(sum("paid")),
            money(Number(all.at(-1)?.open ?? 0)),
          ],
        },
      ],
      list: true,
    };
    return { currency, sheet };
  });
}
