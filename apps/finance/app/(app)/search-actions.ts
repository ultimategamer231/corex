"use server";

import type { ContactKind } from "@/lib/contacts";
import { words } from "@/words";
import type { SearchHit } from "@corex/ui/shell";
import { rows } from "@corex/product/queries";
import { fullName, invoiceName } from "@/lib/invoice-name";
import { hiddenParts } from "@/lib/parts";
import { isReader } from "@/lib/roles";
import { mayBuy } from "@/lib/buying";
import { maySell } from "@/lib/selling";
import { mayKeepStock } from "@/lib/stock-access";
import { getSession } from "@/lib/session";
import { mayWriteHours } from "@/lib/hours-access";
import { navFor } from "@/lib/shell";

const S = words.selling;
const B = words.buying;

/** Characters with a meaning in a PostgREST filter are dropped from the search text. */
function clean(text: string): string {
  return text
    .replace(/[,()%*\\:."']/g, " ")
    .trim()
    .slice(0, 60);
}

/**
 * Top bar search as the signed-in member; row-level security applies. Customers and
 * suppliers by name, invoices and bills by number or name, and the pages in the member's menu.
 */
export async function searchAll(text: string): Promise<SearchHit[]> {
  const term = clean(text);
  if (term.length < 2) return [];
  const { supabase, member } = await getSession();
  const lower = term.toLowerCase();
  const reads = isReader(member.roles);
  const [sells, buys, hidden, hours, stock] = await Promise.all([
    reads || maySell(),
    reads || mayBuy(),
    hiddenParts(),
    mayWriteHours(),
    reads || mayKeepStock(),
  ]);
  const pages: SearchHit[] = navFor(member.roles, { sell: sells, buy: buys, hidden, hours, stock })
    .filter((n) => n.label.toLowerCase().includes(lower))
    .map((n) => ({
      kind: "page",
      id: n.href,
      title: n.label,
      detail: words.menu.found.page,
      href: n.href,
    }));
  const parties = rows(
    await supabase
      .from("counterparties")
      .select("id, name, type")
      .ilike("name", `%${term}%`)
      .order("name")
      .limit(6),
  );
  const hits: SearchHit[] = parties.map((c) => ({
    kind: "party",
    id: c.id,
    title: c.name,
    detail: words.contacts.kinds[c.type as ContactKind],
    href: `/counterparties/${c.id}`,
  }));
  if (sells) {
    const number = /^\d+$/.test(term) ? Number(term) : null;
    let quotes = supabase
      .from("quotes")
      .select("id, number, prefix, contact_id")
      .not("number", "is", null)
      .order("number", { ascending: false })
      .limit(3);
    let query = supabase
      .from("sales_invoices")
      .select("id, number, prefix, series, old_number, contact_id, status")
      .not("number", "is", null)
      .order("number", { ascending: false })
      .limit(6);
    const ids = parties.map((c) => c.id);
    if (number === null) {
      query = query.in("contact_id", ids);
      quotes = quotes.in("contact_id", ids);
    } else {
      query = query.eq("number", number);
      quotes = quotes.eq("number", number);
    }
    const [invoices, offers] =
      number !== null || parties.length > 0
        ? await Promise.all([query.then(rows), quotes.then(rows)])
        : [[], []];
    const name = new Map(parties.map((c) => [c.id, c.name]));
    hits.push(
      ...invoices.map((i) => ({
        kind: "invoice",
        id: i.id,
        title: S.invoice(invoiceName(i)),
        detail: [name.get(i.contact_id), S.state[i.status as keyof typeof S.state]]
          .filter(Boolean)
          .join(", "),
        href: `/invoices/${i.id}`,
      })),
      ...offers.flatMap((q) =>
        q.number === null
          ? []
          : [
              {
                kind: "invoice",
                id: q.id,
                title: S.quote(fullName(q.prefix, q.number)),
                detail: name.get(q.contact_id) ?? "",
                href: `/invoices/quotes/${q.id}`,
              },
            ],
      ),
    );
  }
  if (buys) {
    const inBills = supabase
      .from("bills")
      .select("id, number, status, counterparties(name)")
      .order("bill_date", { ascending: false, nullsFirst: false })
      .order("id")
      .limit(4);
    const found = await Promise.all([
      inBills.ilike("number", `%${term}%`).then(rows),
      parties.length > 0
        ? supabase
            .from("bills")
            .select("id, number, status, counterparties(name)")
            .in(
              "contact_id",
              parties.map((c) => c.id),
            )
            .order("bill_date", { ascending: false, nullsFirst: false })
            .order("id")
            .limit(4)
            .then(rows)
        : [],
    ]);
    hits.push(
      ...[...new Map(found.flat().map((b) => [b.id, b])).values()].map((b) => ({
        kind: "invoice",
        id: b.id,
        title: b.number ? B.bill(b.number) : `${B.title}: ${B.noNumber}`,
        detail: [b.counterparties?.name, B.state[b.status as keyof typeof B.state]]
          .filter(Boolean)
          .join(", "),
        href: `/bills/${b.id}`,
      })),
    );
  }
  return [...hits, ...pages];
}
