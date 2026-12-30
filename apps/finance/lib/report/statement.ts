// The statement of a customer or supplier, one sheet for each currency (FIN-29), from the server or
// from the copy on a device.
import type { Period } from "@corex/product/report-table";
import { words } from "@/words";
import type { Side, StatedLine } from "../books/figures";
import type { Show } from "../show";
import { fileName, money, type Sheet, some } from "./sheet";

const W = words.contacts;
export type { Side };

export function statementSheets(
  lines: readonly StatedLine[],
  contact: { name: string },
  side: Side,
  period: Period,
  show: Show,
): { currency: string; sheet: Sheet }[] {
  return [...new Set(lines.map((l) => l.currency))].map((currency) => {
    const all = lines.filter((l) => l.currency === currency);
    const sum = (key: "charged" | "paid") => all.reduce((s, l) => s + l[key], 0);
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
              cells: [{ day: period.from }, W.before, null, null, money(l.open)],
            }
          : {
              look: "line",
              cells: [
                { day: l.date },
                l.what === "money" ? W.payment(l.memo ?? "") : l.memo,
                some(l.charged),
                some(l.paid),
                money(l.open),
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
            money(all.at(-1)?.open ?? 0),
          ],
        },
      ],
      list: true,
    };
    return { currency, sheet };
  });
}
