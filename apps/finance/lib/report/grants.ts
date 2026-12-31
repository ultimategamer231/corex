// Every grant on one day, each in the currency of its donor, with what is here of it in the main one (FIN-60).
import { words } from "@/words";
import { grantsOn } from "../grants";
import { base, type ReportContext } from "../reports";
import type { FinanceDb } from "../supabase";
import { money, type Sheet } from "./sheet";

export async function grantsSheet(db: FinanceDb, c: Omit<ReportContext, "source">): Promise<Sheet> {
  const W = words.grants;
  const day = c.request.period.to;
  const list = await grantsOn(db, day);
  return {
    ...base(c, {
      when: words.reports.on(c.show.day(day)),
      how: words.reports.ownCurrencies,
    }),
    columns: [
      { label: W.name, kind: "text" },
      { label: W.donor, kind: "text", wide: true },
      { label: W.sheet.agreed, kind: "money", wide: true },
      { label: W.sheet.received, kind: "money", wide: true },
      { label: W.sheet.spent, kind: "money", wide: true },
      { label: W.sheet.left, kind: "money" },
      { label: W.sheet.here(c.business.main_currency), kind: "money" },
    ],
    rows: list.map((g) => {
      const own = (minor: number) => ({ minor, currency: g.currency });
      return {
        look: "line",
        cells: [
          g.name,
          g.counterparties?.name ?? "",
          g.amount_minor === null ? null : own(g.amount_minor),
          own(g.came),
          own(g.spent),
          own((g.amount_minor ?? g.came) - g.spent),
          money(g.here_base),
        ],
        links: [`/grants/${g.id}`],
      };
    }),
    foot:
      list.length > 0
        ? [
            {
              look: "result",
              cells: [
                W.total,
                null,
                null,
                null,
                null,
                null,
                money(list.reduce((sum, g) => sum + g.here_base, 0)),
              ],
            },
          ]
        : [],
    list: true,
  };
}
