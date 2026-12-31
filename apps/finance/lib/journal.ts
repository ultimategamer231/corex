// The journal, as the accountant reads it: entries with both sides (docs/finance-plan.md, F3).
import { rows } from "@corex/product/queries";
import { documentOf, type JournalEntry, kindName } from "./journal-entry";
import { readPage } from "./read-page";
import type { FinanceDb } from "./supabase";

const FIELDS =
  "id, entry_no, entry_date, created_at, memo, source_kind, source_id, reason, corrects_id, journal_lines(line_no, debit_minor, credit_minor, base_debit_minor, base_credit_minor, currency, chart_accounts(code, name, section), counterparties(name), projects(name), branches(name))" as const;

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
    projects: { name: string } | null;
    branches: { name: string } | null;
  }[];
};

/** What an entry without a note is about. */
const kindOf = (raw: Raw) =>
  kindName(
    raw.source_kind,
    raw.journal_lines
      .filter((l) => l.chart_accounts?.section === "money")
      .map((l) => Number(l.base_debit_minor) - Number(l.base_credit_minor)),
  );

function entryFrom(raw: Raw, numbers: Map<string, number>): JournalEntry {
  const lines = raw.journal_lines
    .map((l) => ({
      line_no: l.line_no,
      account: l.chart_accounts?.name ?? "",
      code: l.chart_accounts?.code ?? "",
      contact: l.counterparties?.name ?? null,
      label: [l.projects?.name, l.branches?.name].filter(Boolean).join(", ") || null,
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
    document: documentOf({ source: raw.source_kind, sourceId: raw.source_id }),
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

export async function journalEntry(
  db: FinanceDb,
  /** Its id or its number. */
  asked: string | number,
): Promise<JournalEntry | null> {
  const query = db.from("journal_entries").select(FIELDS);
  const found = rows(
    await (
      typeof asked === "number" ? query.eq("entry_no", asked) : query.eq("id", asked)
    ).maybeSingle(),
  );
  return found ? ((await complete(db, [found]))[0] ?? null) : null;
}

/** "2026-11-01" for "2026-10". */
export function nextMonth(month: string): string {
  const [y = 0, m = 1] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
}
