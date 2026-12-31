// What stands on the shelf at the end of a day, and what it cost (FIN-54). Its total is the account
// "Goods in stock" of that day.
import { selectAll } from "@corex/product/queries";
import { words } from "@/words";
import { base, type ReportContext } from "../reports";
import type { FinanceDb } from "../supabase";
import { money, type Row, type Sheet } from "./sheet";

const W = words.stock.report;

export async function stockSheet(db: FinanceDb, c: Omit<ReportContext, "source">): Promise<Sheet> {
  const day = c.request.period.to;
  const goods = await selectAll((from, to) =>
    db.rpc("stock_on", { p_date: day }).order("name").order("item_id").range(from, to),
  );
  const rows = goods.map((g): Row => {
    const [quantity, value] = [Number(g.quantity), Number(g.value)];
    return {
      look: "line",
      cells: [
        g.name,
        g.code,
        g.unit,
        { count: quantity },
        quantity > 0 ? money(Math.round(value / quantity)) : null,
        money(value),
      ],
      links: [`/stock/items/${g.item_id}`],
    };
  });
  return {
    ...base(c, {
      when: words.reports.on(c.show.day(day)),
      how: words.reports.inCurrency(c.business.main_currency),
    }),
    columns: [
      { label: W.item, kind: "text" },
      { label: W.code, kind: "text", wide: true },
      { label: W.unit, kind: "text", wide: true },
      { label: W.quantity, kind: "count" },
      { label: W.cost, kind: "money", wide: true },
      { label: W.value, kind: "money" },
    ],
    rows,
    foot:
      rows.length > 0
        ? [
            {
              look: "result",
              cells: [
                words.stock.total,
                null,
                null,
                null,
                null,
                money(goods.reduce((sum, g) => sum + Number(g.value), 0)),
              ],
            },
          ]
        : [],
    list: true,
  };
}
