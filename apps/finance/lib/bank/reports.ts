// The two papers of this block as sheets: a finished matching (FIN-28) and a counted cash box (FIN-71). The
// first is made from what was kept when it was finished, so it says the same for ever.
import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { words } from "@/words";
import { fileName, money, type Row, type Sheet, type Value } from "../report/sheet";
import type { Show } from "../show";
import type { FinanceDb } from "../supabase";
import { entryName, localDay } from "./data";

const W = words.bank;

type Kept = {
  account: string;
  currency: string;
  lines: number;
  bank: number;
  books: number;
  start_off: number;
  entry_list: {
    no: number;
    day: string;
    memo: string | null;
    contact: string | null;
    amount: number;
  }[];
  line_list: {
    day: string;
    text: string;
    amount: number;
    state: "left_out" | "later";
    reason: string | null;
  }[];
};
const line = (cells: Value[], look: Row["look"] = "line"): Row => ({ look, cells });

export async function matchingReport(db: FinanceDb, account: string, id: string, show: Show) {
  if (!isUuid(id)) return null;
  const report = await db
    .from("bank_reports")
    .select(
      "id, up_to, figures, reason, finished_name, finished_at, taken_back_name, taken_back_at, taken_back_reason",
    )
    .eq("id", id)
    .eq("account_id", account)
    .maybeSingle()
    .then(rows);
  if (!report) return null;
  const f = report.figures as unknown as Kept;
  const R = W.report;
  const head = (label: string) => line([label, null, null], "head");
  const day = { day: report.up_to };
  const list: Row[] = [line([R.bank, day, money(f.bank)], "sum")];
  if (f.entry_list.length)
    list.push(
      head(R.notAtBank),
      ...f.entry_list.map((e) =>
        line([entryName({ ...e, cancels: false }), { day: e.day }, money(e.amount)]),
      ),
    );
  if (f.line_list.length)
    list.push(
      head(R.notInBooks),
      // What the bank has and the books do not is taken off again.
      ...f.line_list.map((l) =>
        line([
          l.state === "later" ? R.later(l.text) : R.leftOut(l.text, l.reason ?? ""),
          { day: l.day },
          money(-l.amount),
        ]),
      ),
    );
  if (f.start_off !== 0)
    list.push(
      line([[R.start, report.reason].filter(Boolean).join(": "), null, money(f.start_off)]),
    );
  list.push(line([R.books, day, money(f.books)], "result"));
  const sheet: Sheet = {
    slug: fileName(`${R.slug} ${f.account}`),
    title: R.title(f.account),
    when: R.on(show.day(report.up_to)),
    how: words.reports.inCurrency(f.currency),
    currency: f.currency,
    columns: [
      { label: R.what, kind: "text" },
      { label: R.date, kind: "day" },
      { label: R.amount, kind: "money" },
    ],
    rows: list,
    foot: [],
    list: false,
    note: [
      R.lines(f.lines),
      R.finished(report.finished_name, show.day(await localDay(report.finished_at))),
      report.taken_back_at
        ? R.takenBack(
            report.taken_back_name ?? "",
            show.day(await localDay(report.taken_back_at)),
            report.taken_back_reason ?? "",
          )
        : "",
    ]
      .filter(Boolean)
      .join(" "),
  };
  return { sheet, day: report.up_to, takenBack: report.taken_back_at !== null };
}

export async function countReport(
  db: FinanceDb,
  account: { id: string; name: string; currency: string },
  id: string,
  show: Show,
) {
  if (!isUuid(id)) return null;
  const [count, later] = await Promise.all([
    db
      .from("cash_counts")
      .select(
        "id, day, counted_minor, books_minor, difference_minor, reason, pieces, entry_id, counted_name, counted_at",
      )
      .eq("id", id)
      .eq("account_id", account.id)
      .maybeSingle()
      .then(rows),
    db.rpc("after_count", { p_id: id }).then(rows) as unknown as Promise<{
      entries: number;
      amount: number;
    }>,
  ]);
  if (!count) return null;
  const R = W.countReport;
  const { currency } = account;
  const pieces = (count.pieces ?? []) as { value: number; pieces: number }[];
  const sheet: Sheet = {
    slug: fileName(`${R.slug} ${account.name}`),
    title: R.title(account.name),
    when: W.report.on(show.day(count.day)),
    how: words.reports.inCurrency(currency),
    currency,
    columns: [
      { label: W.what, kind: "text" },
      { label: W.amount, kind: "money" },
    ],
    rows: [
      ...pieces.map((p) =>
        line([
          R.of(show.count(p.pieces), show.money(p.value, currency)),
          money(p.value * p.pieces),
        ]),
      ),
      line([R.counted, money(count.counted_minor)], "sum"),
      line([R.books, money(count.books_minor)]),
      {
        look: "result",
        cells: [R.difference, money(count.difference_minor)],
        links: [null, count.entry_id ? `/journal/${count.entry_id}` : null],
      },
    ],
    foot: [],
    list: false,
    note: [
      count.reason ? R.reason(count.reason) : "",
      R.by(count.counted_name, show.day(await localDay(count.counted_at))),
      later.entries > 0 ? R.later(later.entries, show.money(later.amount, currency)) : "",
    ]
      .filter(Boolean)
      .join(" "),
  };
  return { sheet, day: count.day };
}
