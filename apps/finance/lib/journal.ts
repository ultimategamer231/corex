// The journal, as the accountant reads it: entries with both sides (docs/finance-plan.md, F3).
import { rows } from "@corex/product/queries";
import { readPage } from "./read-page";
import type { FinanceDb } from "./supabase";
import { words } from "@/words";

export type JournalLine = {
  line_no: number;
  account: string;
  code: string;
  contact: string | null;
  debit: number;
  credit: number;
  currency: string;
  /** The amount in its own currency. */
  minor: number;
};
export type JournalEntry = {
  id: string;
  number: number;
  date: string;
  madeAt: string;
  what: string;
  source: string;
  sourceId: string;
  reason: string | null;
  corrects: { id: string; number: number } | null;
  lines: JournalLine[];
  /** One side, in the main currency. */
  amount: number;
};

const FIELDS =
  "id, entry_no, entry_date, created_at, memo, source_kind, source_id, reason, corrects_id, journal_lines(line_no, debit_minor, credit_minor, base_debit_minor, base_credit_minor, currency, chart_accounts(code, name, section), counterparties(name))" as const;

type Raw = {
  id: string;
  entry_no: number;
  entry_date: string;
  created_at: string;
  memo: string | null;
  source_kind: string;
  source_id: string;
  reason: string | null;
  corrects_id: string | null;
  journal_lines: {
    line_no: number;
    debit_minor: number;
    credit_minor: number;
    base_debit_minor: number;
    base_credit_minor: number;
    currency: string;
    chart_accounts: { code: string; name: string; section: string } | null;
    counterparties: { name: string } | null;
  }[];
};

const K = words.books.kinds;

/** What an entry without a note is about. */
function kindOf(raw: Raw): string {
  if (raw.source_kind !== "money")
    return raw.source_kind in K ? K[raw.source_kind as keyof typeof K] : K.other;
  const own = raw.journal_lines.filter((l) => l.chart_accounts?.section === "money");
  const came = own.some((l) => Number(l.base_debit_minor) > 0);
  const went = own.some((l) => Number(l.base_credit_minor) > 0);
  return came && went ? K.transfer : came ? K.in : K.out;
}

function entryFrom(raw: Raw, numbers: Map<string, number>): JournalEntry {
  const lines = raw.journal_lines
    .map((l) => ({
      line_no: l.line_no,
      account: l.chart_accounts?.name ?? "",
      code: l.chart_accounts?.code ?? "",
      contact: l.counterparties?.name ?? null,
      debit: Number(l.base_debit_minor),
      credit: Number(l.base_credit_minor),
      currency: l.currency,
      minor: Number(l.debit_minor) + Number(l.credit_minor),
    }))
    .sort((a, b) => a.line_no - b.line_no);
  return {
    id: raw.id,
    number: Number(raw.entry_no),
    date: raw.entry_date,
    madeAt: raw.created_at,
    what: raw.memo ?? lines.find((l) => l.contact)?.contact ?? kindOf(raw),
    source: raw.source_kind,
    sourceId: raw.source_id,
    reason: raw.reason,
    corrects: raw.corrects_id
      ? { id: raw.corrects_id, number: numbers.get(raw.corrects_id) ?? 0 }
      : null,
    lines,
    amount: lines.reduce((sum, l) => sum + l.debit, 0),
  };
}

async function complete(db: FinanceDb, found: Raw[]): Promise<JournalEntry[]> {
  const corrected = found.flatMap((e) => (e.corrects_id ? [e.corrects_id] : []));
  const numbers = corrected.length
    ? rows(await db.from("journal_entries").select("id, entry_no").in("id", corrected))
    : [];
  const byId = new Map(numbers.map((n) => [n.id, Number(n.entry_no)]));
  return found.map((e) => entryFrom(e, byId));
}

/** One page of the journal, the newest first, of all months or of one ("2026-10"). */
export async function journalPage(
  db: FinanceDb,
  { page: asked, month, at }: { page: number; month?: string | undefined; at?: string },
): Promise<{ entries: JournalEntry[]; total: number; page: number }> {
  const { list, total, page } = await readPage(asked, (from, to) => {
    let query = db.from("journal_entries").select(FIELDS, { count: "exact" });
    if (month) query = query.gte("entry_date", `${month}-01`).lt("entry_date", nextMonth(month));
    if (at) query = query.lte("created_at", at);
    return query
      .order("entry_date", { ascending: false })
      .order("entry_no", { ascending: false })
      .range(from, to);
  });
  return { entries: await complete(db, list), total, page };
}

export async function journalEntry(db: FinanceDb, id: string): Promise<JournalEntry | null> {
  const found = rows(await db.from("journal_entries").select(FIELDS).eq("id", id).maybeSingle());
  return found ? ((await complete(db, [found]))[0] ?? null) : null;
}

/** "2026-11-01" for "2026-10". */
export function nextMonth(month: string): string {
  const [y = 0, m = 1] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
}

/** Where the document behind an entry is. */
export function documentOf(entry: Pick<JournalEntry, "source" | "sourceId">): string | null {
  if (entry.source === "money") return `/transactions/${entry.sourceId}`;
  if (entry.source === "sales_invoice") return `/invoices/${entry.sourceId}`;
  if (entry.source === "credit_note") return `/invoices/credit-notes/${entry.sourceId}`;
  if (entry.source === "money_account") return "/accounts";
  if (entry.source === "bill") return `/bills/${entry.sourceId}`;
  if (entry.source === "tax_return") return `/taxes/${entry.sourceId}`;
  if (entry.source === "by_hand") return `/journal/by-hand/${entry.sourceId}`;
  if (entry.source === "day_total") return `/day-totals/${entry.sourceId}`;
  return null;
}
