// The search without internet: the same groups and limits as the one with internet
// (app/(app)/search-actions.ts), in what this person has on the device.
import type { SearchHit } from "@corex/ui/shell";
import { words } from "@/words";
import { billName, billState, invoiceState } from "../doc-state";
import { navFor } from "../shell";
import { openOf } from "./copy";
import type { Lists } from "./lists";
import type { Books } from "./shelf";

const S = words.selling;
const B = words.buying;

export async function searchBooks(
  text: string,
  lists: Lists,
  today: string,
  /** Null for people without the books on their device. */
  books: Books | null,
): Promise<SearchHit[]> {
  const term = text.trim().toLowerCase();
  if (term.length < 2) return [];
  const has = (value: string | null) => value?.toLowerCase().includes(term) === true;
  const { sell, buy, roles } = lists.me;
  const people = lists.contacts.filter((c) => has(c.name));
  const names = new Map(lists.contacts.map((c) => [c.id, c.name]));
  const mine = new Set(people.map((c) => c.id));
  const hits: SearchHit[] = people.slice(0, 6).map((c) => ({
    kind: "party",
    id: c.id,
    title: c.name,
    detail: words.contacts.kinds[c.type],
    href: `/counterparties/${c.id}`,
  }));
  const found = (kind: string | null, contact: string | null) =>
    has(kind) || (contact !== null && mine.has(contact));
  if (books) {
    const docs = (await books.has.documents())
      .filter((d) => d.kind !== "shop" && d.issued !== null && found(d.number, d.contact))
      .sort((a, b) => (b.issued ?? "").localeCompare(a.issued ?? "") || a.id.localeCompare(b.id));
    for (const kind of ["invoice", "bill"] as const) {
      if (!(kind === "invoice" ? sell : buy)) continue;
      for (const d of docs.filter((x) => x.kind === kind).slice(0, 6)) {
        const open = openOf(d, "9999-12-31").minor !== 0;
        const late = open && d.due !== null && d.due < today;
        const status = d.status === "void" ? "void" : open ? (d.status ?? "") : "paid";
        hits.push({
          kind: "invoice",
          id: d.id,
          title: kind === "invoice" ? S.invoice(d.number ?? "") : B.bill(billName(d.number)),
          detail: [
            books.has.nameOf(d.contact),
            (kind === "invoice" ? invoiceState : billState)(status, late).label,
          ]
            .filter(Boolean)
            .join(", "),
          href: `/${kind}s/${d.id}`,
        });
      }
    }
  } else if (sell)
    for (const o of (lists.selling?.open ?? []).filter((x) => found(x.name, x.contact)).slice(0, 6))
      hits.push({
        kind: "invoice",
        id: o.id,
        title: S.invoice(o.name),
        detail: [names.get(o.contact), invoiceState("issued", o.due !== "" && o.due < today).label]
          .filter(Boolean)
          .join(", "),
        href: `/invoices/${o.id}`,
      });
  for (const p of navFor(roles, {
    sell,
    buy,
    hours: Boolean(lists.hours),
    stock: lists.me.stock ?? false,
  }))
    if (has(p.label))
      hits.push({
        kind: "page",
        id: p.href,
        title: p.label,
        detail: words.menu.found.page,
        href: p.href,
      });
  return hits;
}
