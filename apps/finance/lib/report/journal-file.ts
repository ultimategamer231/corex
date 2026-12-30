import type { Period } from "@corex/product/report-table";
import { rows } from "@corex/product/queries";
import { words } from "@/words";
import { kindName } from "../journal-entry";
import type { Show } from "../show";
import type { FinanceDb } from "../supabase";
import { money, type Row, type Sheet, some } from "./sheet";

const W = words.books;
const F = W.file;
/** Entries asked for at once: the database API gives at most 1,000 rows. */
const AT_ONCE = 1000;

/**
 * Every line of the journal, in one list an auditor can sort and add up: both sides in the main
 * currency, and what it was in its own.
 */
export async function journalFile(
  db: FinanceDb,
  period: Period,
  currency: string,
  show: Show,
): Promise<Sheet> {
  const list: Row[] = [];
  let [debit, credit, last] = [0, 0, 0];
  for (;;) {
    const entries = rows(
      await db
        .from("journal_entries")
        .select(
          "entry_no, entry_date, created_at, memo, source_kind, reason, corrects_id, journal_lines(line_no, debit_minor, credit_minor, base_debit_minor, base_credit_minor, currency, chart_accounts(code, name, section), counterparties(name))",
        )
        .gt("entry_no", last)
        .gte("entry_date", period.from)
        .lte("entry_date", period.to)
        .order("entry_no")
        .limit(AT_ONCE),
    );
    for (const e of entries) {
      const lines = e.journal_lines.sort((a, b) => a.line_no - b.line_no);
      const kind = kindName(
        e.source_kind,
        lines
          .filter((l) => l.chart_accounts?.section === "money")
          .map((l) => l.base_debit_minor - l.base_credit_minor),
      );
      for (const l of lines) {
        debit += l.base_debit_minor;
        credit += l.base_credit_minor;
        list.push({
          look: "line",
          cells: [
            { count: e.entry_no },
            { day: e.entry_date },
            l.chart_accounts?.code ?? "",
            l.chart_accounts?.name ?? "",
            some(l.base_debit_minor),
            some(l.base_credit_minor),
            money(l.debit_minor - l.credit_minor, l.currency),
            l.counterparties?.name ?? null,
            e.memo,
            e.corrects_id ? F.takesBack(kind) : kind,
            e.reason,
            { day: e.created_at.slice(0, 10) },
          ],
        });
      }
    }
    last = entries.at(-1)?.entry_no ?? last;
    if (entries.length < AT_ONCE) break;
  }
  return {
    slug: "journal",
    title: W.journal,
    when: words.reports.between(show.day(period.from), show.day(period.to)),
    how: words.reports.inCurrency(currency),
    currency,
    columns: [
      { label: W.number, kind: "count" },
      { label: W.date, kind: "day" },
      { label: F.code, kind: "text" },
      { label: W.account, kind: "text" },
      { label: W.debit, kind: "money" },
      { label: W.credit, kind: "money" },
      { label: F.own, kind: "money" },
      { label: F.contact, kind: "text" },
      { label: F.note, kind: "text" },
      { label: F.kind, kind: "text" },
      { label: F.reason, kind: "text" },
      { label: F.written, kind: "day" },
    ],
    rows: list,
    foot: [
      {
        look: "result",
        cells: [
          null,
          null,
          null,
          W.total,
          money(debit),
          money(credit),
          ...Array<null>(6).fill(null),
        ],
      },
    ],
    list: true,
  };
}
