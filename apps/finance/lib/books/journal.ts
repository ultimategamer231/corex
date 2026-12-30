// The journal and what stands behind a document, from the copy on this device.
import { type JournalEntry, kindName } from "../journal-entry";
import { type Doc, type Entry, isSide, monthOf, type Overview } from "./copy";
import { type Figures, inOrder, WAITING_NO } from "./figures";

const documentIn: Record<string, string> = { sales_invoice: "/invoices/", bill: "/bills/" };

export const waits = (e: { no: number }) => e.no >= WAITING_NO;
const moneyLines = (e: Entry, book: Overview) =>
  e.lines
    .filter((l) => book.accounts.find((a) => a.id === l.account)?.section === "money")
    .map((l) => l.base);
/** What an entry is about, as the journal says it. */
export const aboutOf = (e: Entry, book: Overview) => kindName(e.what, moneyLines(e, book));

/** The invoice or bill that an entry booked. */
export function pageOfEntry(e: Entry, book: Overview): string | null {
  const start = documentIn[e.what];
  const line = e.lines.find(
    (l) => l.doc && isSide(book.accounts.find((a) => a.id === l.account)?.key ?? null),
  );
  return start && line?.doc ? `${start}${line.doc}` : null;
}

export function entryFrom(e: Entry, book: Overview, has: Figures): JournalEntry {
  const accounts = new Map(book.accounts.map((a) => [a.id, a]));
  const lines = e.lines
    .filter((l) => l.base !== 0 || l.minor)
    .map((l, i) => ({
      line_no: i + 1,
      account: accounts.get(l.account)?.name ?? "",
      code: accounts.get(l.account)?.code ?? "",
      contact: has.nameOf(l.contact),
      debit: Math.max(l.base, 0),
      credit: Math.max(-l.base, 0),
      currency: l.currency ?? book.business.currency,
      minor: Math.abs(l.minor ?? l.base),
    }));
  return {
    id: String(e.no),
    number: e.no,
    date: e.date,
    madeAt: "",
    what: e.memo ?? lines.find((l) => l.contact)?.contact ?? aboutOf(e, book),
    document: pageOfEntry(e, book),
    reason: null,
    corrects: e.k ? { id: String(e.k), number: e.k } : null,
    lines,
    amount: lines.reduce((sum, l) => sum + l.debit, 0),
  };
}

const ALL = { from: "0001-01-01", to: "9999-12-31" };

/** One month of the journal, the newest first. What waits here has no entry yet. */
export async function monthOfJournal(has: Figures, month: string): Promise<Entry[]> {
  const found = await has.entries({ from: `${month}-01`, to: `${month}-31` });
  return found.filter((e) => !waits(e)).sort((a, b) => inOrder(b, a));
}

export async function entryNumber(has: Figures, book: Overview, no: number): Promise<Entry | null> {
  // The newest months first: people mostly open what was booked lately.
  for (const month of book.months.toReversed()) {
    const found = (await has.entries(ALL, (_s, m) => m === month)).find((e) => e.no === no);
    if (found) return found;
  }
  return null;
}

/** Everything that happened to one invoice or bill, with what was open after it. */
export async function movesOf(has: Figures, doc: Doc) {
  const months = new Set(doc.moves.map(([date]) => monthOf(date)));
  const entries = new Map((await has.entries(ALL, (_s, m) => months.has(m))).map((e) => [e.no, e]));
  const sign = doc.kind === "bill" ? -1 : 1;
  let open = 0;
  return doc.moves
    .map(([date, minor, , no, currency]) => ({ date, minor: sign * minor, no, currency }))
    .filter((m) => m.minor !== 0)
    .sort(inOrder)
    .map((m) => {
      open += m.minor;
      return { ...m, open, entry: entries.get(m.no) };
    });
}
