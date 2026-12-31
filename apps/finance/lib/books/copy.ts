// The copy of the books on a device: what the server sends (books_since), and how it is kept,
// month by month. Pure functions, the same in the browser and in the tests.
import { addEntry, noSums, plus, type Sums } from "./sums";

type Nothing = null | undefined;
/** [account, value in the main currency (debit above zero), only billed, amount, currency, document, contact, memo] */
export type PackedLine = [
  number,
  number,
  0 | 1,
  (number | null)?,
  (string | null)?,
  (string | null)?,
  (string | null)?,
  string?,
];
/** What the server made of an entry for the reports (0018_reading.sql). */
type More<A> = {
  /** Lines on paid basis: account, value, what they belong to: a bill, an invoice or a payroll. */
  p?: [A, number, 0 | 1 | 2][];
  /** Cash flow: part, account, amount. */
  c?: [string, A, number][];
  /** Sales: customer, product, quantity, amount; and the same on paid basis when it is another. */
  s?: [string | null, string | null, number | null, number][];
  q?: [string | null, string | null, number | null, number][];
  /** Tax: side, rate, other, net, tax, cost. */
  t?: ["sold" | "bought", A | null, 0 | 1, number, number, number][];
  /** The number of the entry it corrects. */
  k?: number;
};
/** [number, date, kind, what, memo, lines, more] */
export type PackedEntry = [
  number,
  string,
  string,
  string,
  string | null,
  PackedLine[],
  More<number>?,
];
export type PackedAccount = [
  id: string,
  code: string,
  name: string,
  type: string,
  section: string,
  key: string | null,
  currency?: string | null,
];
export type PackedDoc = [
  id: string,
  kind: DocKind,
  number: string | null,
  contact: string | null,
  name: string | null,
  issued: string | null,
  due: string | null,
  currency: string | null,
  total: number | null,
  status: string | null,
];
export type DocKind = "invoice" | "bill" | "shop";
export type Answer = {
  last: number;
  business: { currency: string; kind: string; first_month: number; basis: Basis; start: string };
  accounts: PackedAccount[];
  rates: [id: string, name: string, percent: number][];
  docs: PackedDoc[];
  entries: PackedEntry[];
};

export type Basis = "billed" | "paid";
export type Account = {
  id: string;
  code: string;
  name: string;
  type: "asset" | "liability" | "equity" | "income" | "cost";
  section: string;
  key: string | null;
  /** Of a cash box or bank, which has only one. */
  currency: string | null;
};
/** Goes up when the copy is built in another way: then a device fetches all of it again. */
export const COPY_VERSION = 6;
export type Overview = {
  version: number;
  last: number;
  /** The last entry the server had when this was fetched: above `last`, the rest is on its way. */
  of: number;
  business: Answer["business"];
  /** In the order of the chart. */
  accounts: Account[];
  rates: Record<string, { name: string; percent: number }>;
  /** The months that have entries, and those that have documents, each sorted. */
  months: string[];
  docMonths: string[];
};
export type Line = {
  account: string;
  /** In the main currency; debit above zero. */
  base: number;
  onlyBilled: boolean;
  /** Only when it is not in the main currency. */
  minor?: number;
  currency?: string;
  doc?: string;
  contact?: string;
  memo?: string;
};
export type Entry = {
  no: number;
  date: string;
  kind: string;
  what: string;
  memo: string | null;
  lines: Line[];
} & More<string>;
/** The entries of one month, in the order they were booked. */
export type Month = Entry[];
/** An invoice or bill with everything that changed what is open: [date, own currency, main currency, entry]. */
export type Doc = {
  id: string;
  kind: DocKind;
  number: string | null;
  contact: string | null;
  name: string | null;
  issued: string | null;
  due: string | null;
  currency: string | null;
  total: number | null;
  status: string | null;
  moves: [date: string, minor: number, base: number, entry: number, currency: string][];
};
export type Docs = Record<string, Doc>;

export const EMPTY: Overview = {
  version: COPY_VERSION,
  last: 0,
  of: 0,
  business: { currency: "", kind: "shop", first_month: 1, basis: "billed", start: "" },
  accounts: [],
  rates: {},
  months: [],
  docMonths: [],
};
/** How much of the books is here, in percent. Reports of half the books would look right and be wrong. */
export const shareOf = ({ last, of }: Pick<Overview, "last" | "of">) =>
  last >= of ? 100 : Math.min(99, Math.floor((last * 100) / of));
export const monthOf = (date: string) => date.slice(0, 7);
/** Documents are kept by the month they were made in; a shop has no such day. */
export const docMonthOf = (doc: Pick<Doc, "issued">) => (doc.issued ? monthOf(doc.issued) : "none");

/** What one answer adds: whole entries and sums for each month, and documents as they are now. */
export type News = {
  overview: Overview;
  months: Map<string, Month>;
  sums: Map<string, Sums>;
  /** By month; the moves are only the new ones. */
  docs: Map<string, Docs>;
};

const given = <T>(value: T | Nothing): value is T => value !== null && value !== undefined;

/**
 * Reads one answer of the server. Entries that are already there are left out, so an answer that
 * arrives twice changes nothing.
 */
export function readAnswer(old: Overview, answer: Answer): News {
  const ids = answer.accounts.map(([id]) => id);
  const idOf = (n: number) => {
    const id = ids[n];
    if (!id) throw new Error("The answer names an account it does not have");
    return id;
  };
  const types = new Map(answer.accounts.map(([id, , , type]) => [id, type]));
  const rateOf = (n: number | null) => (n === null ? null : (answer.rates[n]?.[0] ?? null));
  const sides = new Set(answer.accounts.filter(([, , , , , key]) => isSide(key)).map(([id]) => id));
  const months = new Map<string, Month>();
  const sums = new Map<string, Sums>();
  const docs = new Map<string, Docs>();
  const known = new Map<string, Doc>();
  for (const [id, kind, number, contact, name, issued, due, currency, total, status] of answer.docs)
    known.set(id, {
      id,
      kind,
      number,
      contact,
      name,
      issued,
      due,
      currency,
      total,
      status,
      moves: [],
    });
  let last = old.last;
  for (const [no, date, kind, what, memo, lines, more] of answer.entries) {
    if (no <= last) continue;
    // The numbers have no gap, so a hole means that something is missing on the way.
    if (no !== last + 1) throw new Error(`Entry ${last + 1} is missing`);
    last = no;
    const entry: Entry = {
      no,
      date,
      kind,
      what,
      memo,
      lines: lines.map(([n, base, only, minor, currency, doc, contact, text]) => ({
        account: idOf(n),
        base,
        onlyBilled: only === 1,
        ...(given(currency) ? { minor: minor ?? 0, currency } : {}),
        ...(given(doc) ? { doc } : {}),
        ...(given(contact) ? { contact } : {}),
        ...(given(text) ? { memo: text } : {}),
      })),
      ...(more?.p ? { p: more.p.map(([n, base, of]) => [idOf(n), base, of]) } : {}),
      ...(more?.c ? { c: more.c.map(([part, n, amount]) => [part, idOf(n), amount]) } : {}),
      ...(more?.s ? { s: more.s } : {}),
      ...(more?.q ? { q: more.q } : {}),
      ...(more?.t ? { t: more.t.map(([side, n, ...rest]) => [side, rateOf(n), ...rest]) } : {}),
      ...(more?.k ? { k: more.k } : {}),
    };
    const month = monthOf(date);
    const part = months.get(month) ?? [];
    part.push(entry);
    months.set(month, part);
    const sum = sums.get(month) ?? noSums();
    addEntry(sum, entry, types);
    sums.set(month, sum);
    for (const l of entry.lines) {
      const doc = sides.has(l.account) && l.doc ? known.get(l.doc) : undefined;
      if (doc)
        doc.moves.push([
          date,
          l.currency ? (l.minor ?? 0) : l.base,
          l.base,
          no,
          l.currency ?? answer.business.currency,
        ]);
    }
  }
  for (const doc of known.values()) {
    const month = docMonthOf(doc);
    docs.set(month, { ...docs.get(month), [doc.id]: doc });
  }
  const sorted = (all: Iterable<string>) => [...new Set(all)].sort();
  return {
    overview: {
      version: COPY_VERSION,
      last,
      of: Math.max(last, answer.last),
      business: answer.business,
      accounts: answer.accounts.map(([id, code, name, type, section, key, currency]) => ({
        id,
        code,
        name,
        type: type as Account["type"],
        section,
        key,
        currency: currency ?? null,
      })),
      rates: Object.fromEntries(
        answer.rates.map(([id, name, percent]) => [id, { name, percent: Number(percent) }]),
      ),
      months: sorted([...old.months, ...months.keys()]),
      docMonths: sorted([...old.docMonths, ...docs.keys()]),
    },
    months,
    sums,
    docs,
  };
}
export const isSide = (key: string | null) => key === "customers" || key === "suppliers";

/** Documents as they are now, with the moves from before and the new ones. */
export function joinDocs(old: Docs, news: Docs): Docs {
  const all = { ...old };
  for (const doc of Object.values(news))
    all[doc.id] = { ...doc, moves: [...(old[doc.id]?.moves ?? []), ...doc.moves] };
  return all;
}

/** What is open of a document on a day, in its own currency and at its value in the books. */
export function openOf(doc: Doc, day: string): { minor: number; base: number; currency: string } {
  let [minor, base, currency] = [0, 0, ""];
  for (const [date, own, main, , code] of doc.moves) {
    if (date > day) continue;
    minor = plus(minor, own);
    base = plus(base, main);
    if (own !== 0 && code > currency) currency = code;
  }
  return { minor, base, currency };
}
