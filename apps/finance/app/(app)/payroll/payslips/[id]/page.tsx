import { isUuid } from "@corex/product/ids";
import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getBusiness, getShow } from "@/lib/business";
import { rateLine, type RunRates } from "@/lib/pay-rules";
import { requirePayroll } from "@/lib/payroll-access";
import { lineName, loadSlip, RUN_LOOK, workedText, type YearNote } from "@/lib/payroll";
import { words } from "@/words";

const W = words.payroll;
export const metadata: Metadata = { title: W.slip };

/** One payslip with how each line of it was worked out (FIN-51). */
export default async function PayslipPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requirePayroll({ single: true });
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [found, show, business] = await Promise.all([
    loadSlip(supabase, id),
    getShow(),
    getBusiness(),
  ]);
  if (!found) notFound();
  const { slip, lines } = found;
  const { payroll_runs: run, employees: e } = slip;
  const draft = run.status === "draft";
  const { currency } = slip;
  const worked = workedText(slip, show);
  const rates = Object.entries(slip.rates as RunRates);
  const own = lines.filter((l) => l.kind !== "employer");
  const employer = lines.filter((l) => l.kind === "employer");
  const note = (slip.year_note ?? []) as YearNote[];
  const how = (l: (typeof lines)[number]) =>
    l.table_currency && l.table_currency !== currency
      ? W.inTable(
          show.money(
            Number(l.table_pay_minor) + Number(l.table_extra_minor ?? 0),
            l.table_currency,
          ),
          show.money(l.table_tax_minor, l.table_currency),
        )
      : l.counted_minor === null
        ? null
        : W.counted(show.money(l.counted_minor, currency));
  const table = (label: string, list: typeof lines, total: string, sum: number) => (
    <TableScroll label={label}>
      <Table>
        <thead>
          <tr>
            <Th>{label}</Th>
            <Th className="@max-md:hidden">{W.onlyKind}</Th>
            <Th numeric>{W.amount}</Th>
          </tr>
        </thead>
        <tbody>
          {list.map((l) => (
            <tr key={l.id}>
              <Td>
                <span className="font-semibold">{lineName(l)}</span>
                {how(l) ? <span className="block text-sm text-muted">{how(l)}</span> : null}
              </Td>
              <Td className="@max-md:hidden">{W.kindOf[l.kind as keyof typeof W.kindOf]}</Td>
              <Td numeric>
                {show.money(
                  ["deduction", "tax", "share", "loan"].includes(l.kind)
                    ? -Number(l.amount_minor)
                    : l.amount_minor,
                  currency,
                )}
              </Td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <Td>{total}</Td>
            <Td className="@max-md:hidden" />
            <Td numeric>{show.money(sum, currency)}</Td>
          </tr>
        </tfoot>
      </Table>
    </TableScroll>
  );
  return (
    <>
      <PageHeader
        title={`${e.first_name} ${e.last_name}`}
        description={show.month(run.period_month)}
        back={{ href: `/payroll/runs/${run.id}`, label: W.run(show.month(run.period_month)) }}
        sign={
          <State look={RUN_LOOK[run.status as keyof typeof RUN_LOOK]}>
            {draft ? W.slipDraft : W.states[run.status as keyof typeof W.states]}
          </State>
        }
        actions={
          draft ? null : (
            <a
              href={`/payroll/payslips/${id}/pdf`}
              className={buttonVariants({ variant: "secondary" })}
            >
              {W.slipPdf}
            </a>
          )
        }
      />
      <div className="flex max-w-3xl flex-col gap-5">
        {worked ? <p>{`${W.worked}: ${worked}`}</p> : null}
        {table(W.slipLines, own, W.net, Number(slip.net_minor))}
        {employer.length > 0
          ? table(W.employerPays, employer, W.employer, Number(slip.employer_minor))
          : null}
        {rates.length > 0 ? (
          <div className="text-[15px] text-muted">
            {rates.map(([c, r]) => (
              <p key={c}>{rateLine(c, business.main_currency, r, show)}</p>
            ))}
          </div>
        ) : null}
        {note.map((n) => (
          <Card key={n.rule} className="p-4 sm:p-6">
            <h2 className="font-display text-[19px] font-bold">{W.yearTitle}</h2>
            <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-3">
              {(
                [
                  [W.yearPay, n.pay],
                  [W.yearDue, n.due],
                  [W.yearKept, n.kept],
                ] as const
              ).map(([label, minor]) => (
                <div key={label}>
                  <dt className="text-sm text-muted">{label}</dt>
                  <dd className="font-semibold tabular-nums">{show.money(minor, n.currency)}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-muted">{n.settled ? W.yearSettled : W.yearOpen}</p>
          </Card>
        ))}
      </div>
    </>
  );
}
