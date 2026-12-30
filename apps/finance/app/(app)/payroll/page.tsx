import { todayIso } from "@corex/product/format";
import { Input } from "@corex/ui/components/input";
import { cn } from "@corex/ui/lib/utils";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { Card } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PartNote } from "@/components/part-note";
import { PayrollTabs } from "@/components/payroll/tabs";
import { NothingYet } from "@/components/selling/list";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getShow } from "@/lib/business";
import { getSettings } from "@/lib/org";
import { pageFrom } from "@/lib/pages";
import { RUN_LOOK, type RunState, runTotals } from "@/lib/payroll";
import { pageHref, readPage } from "@/lib/read-page";
import { requirePayroll } from "@/lib/payroll-access";
import { words } from "@/words";
import { prepareRun } from "./actions";

const W = words.payroll;
export const metadata: Metadata = { title: W.title };

type Props = { searchParams: Promise<{ page?: string }> };

export default async function PayrollPage({ searchParams }: Props) {
  const access = await requirePayroll();
  const { supabase, change, only } = access;
  const [settings, show, params] = await Promise.all([getSettings(), getShow(), searchParams]);
  const runs = await readPage(pageFrom(params.page), (from, to) =>
    supabase
      .from("payroll_runs")
      .select("id, period_month, status", { count: "exact" })
      .order("period_month", { ascending: false })
      .range(from, to),
  );
  const totals = await runTotals(supabase, runs.list);
  return (
    <>
      <PageHeader title={W.title} description={W.about} />
      <PayrollTabs here="/payroll" access={access} />
      {only ? <PartNote part="payroll" /> : null}
      <div
        className={cn(
          "grid items-start gap-5",
          change && "xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]",
        )}
      >
        {runs.total === 0 ? (
          <NothingYet title={W.none} about={change ? W.noneAbout : W.noneRead} />
        ) : (
          <TableScroll
            label={W.title}
            foot={
              <Pages
                label={W.title}
                page={runs.page}
                total={runs.total}
                hrefFor={pageHref("/payroll", {})}
              />
            }
          >
            <Table>
              <thead>
                <tr>
                  <Th>{W.month}</Th>
                  <Th>{W.state}</Th>
                  <Th numeric className="@max-xl:hidden">
                    {W.people}
                  </Th>
                  <Th numeric>{W.net}</Th>
                </tr>
              </thead>
              <tbody>
                {runs.list.map((r) => {
                  const state = r.status as RunState;
                  return (
                    <tr key={r.id}>
                      <Td className="py-0">
                        <Link
                          className="inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline underline-offset-[3px] hover:decoration-2"
                          href={`/payroll/runs/${r.id}`}
                        >
                          {show.month(r.period_month)}
                        </Link>
                      </Td>
                      <Td>
                        <State look={RUN_LOOK[state]}>{W.states[state]}</State>
                      </Td>
                      <Td numeric className="@max-xl:hidden">
                        {totals.of(r.id).reduce((sum, t) => sum + t.people, 0)}
                      </Td>
                      <Td numeric>
                        {totals.of(r.id).map((t) => (
                          <span key={t.currency} className="block">
                            {show.money(t.net_minor, t.currency)}
                          </span>
                        ))}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </TableScroll>
        )}
        {change ? (
          <Card className="p-4 sm:p-6" aria-labelledby="prepare">
            <h2 id="prepare" className="font-display text-[19px] font-bold">
              {W.prepare}
            </h2>
            <p className="mt-1 mb-4 text-[15px] text-muted">{W.prepareAbout}</p>
            <ActionForm action={prepareRun} resetOnSuccess={false} aria-label={W.prepare}>
              <FormField name="month" label={W.month} required>
                <Input type="month" defaultValue={todayIso(settings.timezone).slice(0, 7)} />
              </FormField>
              <div>
                <SubmitButton variant="accent" pendingLabel={W.preparing}>
                  {W.prepareNow}
                </SubmitButton>
              </div>
            </ActionForm>
          </Card>
        ) : null}
      </div>
    </>
  );
}
