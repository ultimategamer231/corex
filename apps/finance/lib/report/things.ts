// What the business owns and what it borrowed, on one day (FIN-55, FIN-56, FIN-109). What stands in the books
// and is on neither list has a line of its own, so the totals are the ones of the balance sheet.
import { selectAll } from "@corex/product/queries";
import { words } from "@/words";
import { base, type ReportContext } from "../reports";
import type { FinanceDb } from "../supabase";
import { money, type Row, type Sheet } from "./sheet";

type Context = Omit<ReportContext, "source">;
const about = (c: Context) =>
  base(c, {
    when: words.reports.on(c.show.day(c.request.period.to)),
    how: words.reports.inCurrency(c.business.main_currency),
  });
const sum = <T>(list: T[], of: (row: T) => number) => list.reduce((all, row) => all + of(row), 0);

export async function thingsSheet(db: FinanceDb, c: Context): Promise<Sheet> {
  const W = words.things;
  const R = W.report;
  // Few enough to be read at once; the order of the function is by category and day.
  const list = await selectAll((from, to) =>
    db.rpc("things_on", { p_date: c.request.period.to }).range(from, to),
  );
  const rows = list.map((t): Row => ({
    look: "line",
    cells: [
      t.id ? t.name : t.lost > 0 ? R.restLost : R.rest,
      t.account_name,
      t.code,
      t.place,
      t.bought_on ? c.show.day(t.bought_on) : null,
      money(t.cost),
      money(t.lost),
      money(t.worth),
    ],
    links: [t.id ? `/owned/${t.id}` : "/owned"],
  }));
  return {
    ...about(c),
    columns: [
      { label: W.thing, kind: "text" },
      { label: R.category, kind: "text", wide: true },
      { label: R.code, kind: "text", wide: true },
      { label: R.place, kind: "text", wide: true },
      { label: W.bought, kind: "text", wide: true },
      { label: W.cost, kind: "money" },
      { label: W.lost, kind: "money", wide: true },
      { label: W.worth, kind: "money" },
    ],
    rows,
    foot:
      rows.length > 0
        ? [
            {
              look: "result",
              cells: [
                W.total,
                null,
                null,
                null,
                null,
                money(sum(list, (t) => t.cost)),
                money(sum(list, (t) => t.lost)),
                money(sum(list, (t) => t.worth)),
              ],
            },
          ]
        : [],
    list: true,
  };
}

export async function loansSheet(db: FinanceDb, c: Context): Promise<Sheet> {
  const W = words.loans;
  const R = W.report;
  const list = await selectAll((from, to) =>
    db.rpc("loans_on", { p_date: c.request.period.to }).range(from, to),
  );
  const inIts = (minor: number | null, currency: string) =>
    minor === null ? null : { minor, currency };
  const rows = list.map((l): Row => ({
    look: "line",
    cells: [
      l.id ? l.name : R.rest,
      l.contact,
      l.got_on ? c.show.day(l.got_on) : null,
      inIts(l.amount, l.currency),
      inIts(l.back, l.currency),
      inIts(l.interest, l.currency),
      inIts(l.left_minor, l.currency),
      money(l.left_base),
    ],
    links: [l.id ? `/loans/${l.id}` : "/loans"],
  }));
  return {
    ...about(c),
    columns: [
      { label: W.loan, kind: "text" },
      { label: W.lender, kind: "text", wide: true },
      { label: W.day_, kind: "text", wide: true },
      { label: R.borrowed, kind: "money", wide: true },
      { label: R.back, kind: "money", wide: true },
      { label: R.interest, kind: "money", wide: true },
      { label: R.left, kind: "money", wide: true },
      { label: R.worth(c.business.main_currency), kind: "money" },
    ],
    rows,
    foot:
      rows.length > 0
        ? [
            {
              look: "result",
              cells: [
                words.things.total,
                null,
                null,
                null,
                null,
                null,
                null,
                money(sum(list, (l) => l.left_base)),
              ],
            },
          ]
        : [],
    list: true,
  };
}
