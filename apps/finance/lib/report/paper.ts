// A report as PDF, from the same data as the screen (FIN-08).
import type { ReportPaper } from "@corex/pdf/business-report";
import { words } from "@/words";
import type { Show } from "../show";
import type { Column, Sheet } from "./sheet";
import { written } from "./write";

const W = words.reports;
const WIDTH: Record<Column["kind"], number> = {
  text: 2.4,
  money: 1.25,
  count: 0.8,
  share: 0.8,
  day: 1.1,
};

export function reportPaper(
  sheet: Sheet,
  seller: { name: string; lines: string[]; logo: string | null; color: string },
  show: Show,
  madeOn: string,
): ReportPaper {
  const cells = (row: Sheet["rows"][number]) =>
    row.cells.map((value) => written(value, sheet, show));
  return {
    title: sheet.title,
    about: [sheet.when, sheet.how].join(", "),
    seller: { name: seller.name, lines: seller.lines },
    logo: seller.logo,
    color: seller.color,
    columns: sheet.columns.map((c) => ({
      // A day stays on one line.
      label: c.label.replace(/(\d) (\p{L}+) (\d{4})/gu, "$1\u00a0$2\u00a0$3"),
      numeric: c.kind !== "text" && c.kind !== "day",
      // The number of an account needs very little room.
      width: c.kind === "text" && c.label === W.code ? 0.7 : WIDTH[c.kind],
    })),
    rows: sheet.rows.map((row) => ({ look: row.look, cells: cells(row) })),
    foot: sheet.rows.length > 0 ? sheet.foot.map(cells) : [],
    none: W.none,
    extra: sheet.extra
      ? {
          title: sheet.extra.title,
          rows: sheet.extra.rows.map(([label, minor, strong]) => ({
            label,
            value: show.amount(minor, sheet.currency),
            strong: strong ?? false,
          })),
        }
      : null,
    note: sheet.note ?? null,
    madeOn: W.madeOn(madeOn),
    page: words.lists.pageOf,
  };
}
