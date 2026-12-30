import { isUuid } from "@corex/product/ids";
import { notFound } from "next/navigation";
import { getShow } from "@/lib/business";
import { dueList, loadDues, type OwedKey } from "@/lib/pay-rules";
import { requirePayroll } from "@/lib/payroll-access";
import { reportFile } from "@/lib/report/load";
import { fileName, money, type Column, type Sheet, type Value } from "@/lib/report/sheet";
import { words } from "@/words";

const W = words.payroll;

/** The list for the tax office, for social security or for a pension, as an Excel file (FIN-51). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requirePayroll({ single: true });
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [[due], show] = await Promise.all([loadDues(supabase, { id }), getShow()]);
  if (!due || due.kind === "net") notFound();
  const list = await dueList(supabase, due);
  const { currency } = due;
  const { period_month: month } = due.payroll_runs;
  const counted = list.some((l) => l.counted !== null);
  const both = Number(due.employer_minor) !== 0;
  const key = (due.pay_rules?.owed_key ?? "other_deductions_due") as OwedKey;
  const some = <T>(when: boolean, value: T): T[] => (when ? [value] : []);
  const columns: Column[] = [
    { label: W.employee, kind: "text" },
    { label: W.dueNumber[key], kind: "text" },
    ...some(counted, { label: W.dueCounted, kind: "money" } as Column),
    ...some(both, { label: W.dueEmployee, kind: "money" } as Column),
    ...some(both, { label: W.dueEmployer, kind: "money" } as Column),
    { label: both ? W.dueSum : W.amount, kind: "money" },
  ];
  const sums = (own: number, employer: number, on: number | null): Value[] => [
    ...some(counted, on === null ? null : money(on, currency)),
    ...some(both, money(own, currency)),
    ...some(both, money(employer, currency)),
    money(own + employer, currency),
  ];
  const sheet: Sheet = {
    slug: fileName(due.name),
    title: W.dueName(due.name, show.month(month)),
    when: show.month(month),
    how: [due.authority, currency].filter(Boolean).join(", "),
    currency,
    columns,
    rows: list.map((l) => ({
      look: "line",
      cells: [l.name, l.number ?? "", ...sums(l.own, l.employer, l.counted)],
    })),
    foot: [
      {
        look: "result",
        cells: [
          W.total(currency),
          null,
          ...sums(Number(due.employee_minor), Number(due.employer_minor), null),
        ],
      },
    ],
    list: true,
  };
  return reportFile(supabase, sheet, "xlsx", [month]);
}
