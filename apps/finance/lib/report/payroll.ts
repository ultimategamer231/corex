import { selectAll } from "@corex/product/queries";
import { words } from "@/words";
import { base, type ReportContext } from "../reports";
import type { FinanceDb } from "../supabase";
import { money, type Row, type Sheet, type Value } from "./sheet";

const W = words.reports;
const line = (cells: Value[], links: string[]): Row => ({ look: "line", cells, links });
/** Approved and paid payrolls, each currency by itself. */
export async function payrollSheet(
  db: FinanceDb,
  c: Omit<ReportContext, "source">,
): Promise<Sheet> {
  const { request, show } = c;
  const { period } = request;
  const runs = await selectAll((from, to) =>
    db
      .from("payroll_runs")
      .select(
        "id, period_month, status, payslips(currency, gross_minor, total_deductions_minor, net_minor)",
      )
      .gte("period_month", `${period.from.slice(0, 7)}-01`)
      .lte("period_month", period.to)
      .neq("status", "draft")
      .order("period_month")
      .order("id")
      .range(from, to),
  );
  type Sums = { people: number; gross: number; deductions: number; net: number };
  const add = (into: Map<string, Sums>, currency: string, s: Sums) => {
    const t = into.get(currency) ?? { people: 0, gross: 0, deductions: 0, net: 0 };
    into.set(currency, {
      people: t.people + s.people,
      gross: t.gross + s.gross,
      deductions: t.deductions + s.deductions,
      net: t.net + s.net,
    });
  };
  const cells = (currency: string, s: Sums): Value[] => [
    money(s.gross, currency),
    money(s.deductions, currency),
    money(s.net, currency),
  ];
  const totals = new Map<string, Sums>();
  const list: Row[] = [];
  for (const run of runs) {
    const by = new Map<string, Sums>();
    for (const p of run.payslips)
      add(by, p.currency, {
        people: 1,
        gross: Number(p.gross_minor),
        deductions: Number(p.total_deductions_minor),
        net: Number(p.net_minor),
      });
    for (const [currency, s] of [...by].sort()) {
      add(totals, currency, s);
      list.push(
        line(
          [
            show.month(run.period_month),
            run.status === "paid" ? W.payrollStates.paid : W.payrollStates.approved,
            { count: s.people },
            ...cells(currency, s),
          ],
          [`/payroll/runs/${run.id}`],
        ),
      );
    }
  }
  return {
    ...base(c, {
      when: W.between(show.day(period.from), show.day(period.to)),
      how: W.ownCurrencies,
    }),
    columns: [
      { label: W.month, kind: "text" },
      { label: W.status, kind: "text", wide: true },
      { label: W.payslips, kind: "count", wide: true },
      { label: W.gross, kind: "money", wide: true },
      { label: W.deductions, kind: "money", wide: true },
      { label: W.netPay, kind: "money" },
    ],
    rows: list,
    foot: [...totals].sort().map(([currency, s]) => ({
      look: "result" as const,
      cells: [W.payrollTotal(currency), null, null, ...cells(currency, s)],
    })),
    list: true,
  };
}
