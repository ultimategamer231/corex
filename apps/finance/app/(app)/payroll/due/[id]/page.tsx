import { currencyInfo } from "@corex/core/money-any";
import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type * as React from "react";
import { Card, CardHead } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PayDue } from "@/components/payroll/pay-due";
import { SideCard } from "@/components/selling/side";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getShow } from "@/lib/business";
import { loadFormBasics, loadPlaces } from "@/lib/money-forms";
import { pageFrom, pageOf } from "@/lib/pages";
import { dueList, dueState, loadDues, openOfDue, type OwedKey } from "@/lib/pay-rules";
import { requirePayroll } from "@/lib/payroll-access";
import { pageHref } from "@/lib/read-page";
import { MANAGER } from "@/lib/roles";
import { memberHas } from "@/lib/session";
import { numberStyle } from "@/lib/show";
import { words } from "@/words";

const W = words.payroll;
export const metadata: Metadata = { title: W.due };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ page?: string }> };

/** What one month owes to one office: how much, who it is for, and paying it (FIN-51). */
export default async function DuePage({ params, searchParams }: Props) {
  const { supabase, member, pay } = await requirePayroll();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const page = pageFrom((await searchParams).page);
  const [[due], show, basics] = await Promise.all([
    loadDues(supabase, { id }),
    getShow(),
    loadFormBasics(),
  ]);
  if (!due || due.kind === "net") notFound();
  const office = memberHas(member, MANAGER);
  const [list, payments, same, places] = await Promise.all([
    pay ? dueList(supabase, due) : [],
    supabase
      .from("payroll_due_payments")
      .select("entry_id, amount_minor, money_entries(entry_date, reference)")
      .eq("due_id", id)
      .eq("status", "posted")
      .order("entry_id")
      .limit(200)
      .then(rows),
    due.rule_id
      ? loadDues(supabase, { rule: due.rule_id, currency: due.currency })
      : loadDues(supabase, { component: due.component_id ?? "", currency: due.currency }),
    office ? loadPlaces(supabase, false) : [],
  ]);
  const { currency } = due;
  const month = show.month(due.payroll_runs.period_month);
  const state = dueState(due, basics.today);
  const open = openOfDue(due);
  const others = same
    .filter((d) => d.id !== id && openOfDue(d) !== 0)
    .sort((a, b) => a.payroll_runs.period_month.localeCompare(b.payroll_runs.period_month));
  const key = (due.pay_rules?.owed_key ?? "other_deductions_due") as OwedKey;
  const missing = list.filter((l) => !l.number).length;
  const counted = list.some((l) => l.counted !== null);
  const both = Number(due.employer_minor) !== 0;
  const facts: [string, React.ReactNode][] = [
    [W.ruleAuthority, due.authority],
    [W.owedDue, due.due_on ? show.day(due.due_on) : null],
    ...(both
      ? [
          [W.dueEmployeeSum, show.money(due.employee_minor, currency)] as [string, string],
          [W.dueEmployerSum, show.money(due.employer_minor, currency)] as [string, string],
        ]
      : []),
    [W.dueWhole, show.money(due.amount_minor, currency)],
    [W.owedAll, Number(due.paid_minor) === 0 ? null : show.money(due.paid_minor, currency)],
  ];
  return (
    <>
      <PageHeader
        title={W.dueName(due.name, month)}
        back={{ href: "/payroll/due", label: W.due }}
        sign={<State look={state.look}>{state.text}</State>}
        actions={
          <>
            {list.length > 0 ? (
              <a
                href={`/payroll/due/${id}/export`}
                className={buttonVariants({ variant: "secondary" })}
              >
                {W.dueExcel}
              </a>
            ) : null}
            {office && open > 0 ? (
              <PayDue
                id={crypto.randomUUID()}
                due={id}
                name={W.dueName(due.name, month)}
                open={open}
                currency={currency}
                unit={10 ** currencyInfo(currency).decimals}
                decimal={numberStyle(basics.country).decimal}
                others={others.map((d) => ({
                  id: d.id,
                  open: openOfDue(d),
                  name: show.month(d.payroll_runs.period_month),
                  text: show.money(Math.abs(openOfDue(d)), currency),
                }))}
                places={places}
                main={basics.main}
                today={basics.today}
              />
            ) : null}
          </>
        }
      />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          {open < 0 ? <Alert tone="info">{W.dueBack}</Alert> : null}
          {pay ? (
            <TableScroll
              label={W.dueList}
              head={
                <CardHead id="list" title={W.dueList} line>
                  <p className="w-full text-[15px] text-muted">{W.dueListAbout}</p>
                </CardHead>
              }
              foot={
                <Pages
                  label={W.dueList}
                  page={page}
                  total={list.length}
                  hrefFor={pageHref(`/payroll/due/${id}`, {})}
                />
              }
            >
              <Table>
                <thead>
                  <tr>
                    <Th>{W.employee}</Th>
                    <Th className="@max-xl:hidden">{W.dueNumber[key]}</Th>
                    {counted ? (
                      <Th numeric className="@max-2xl:hidden">
                        {W.dueCounted}
                      </Th>
                    ) : null}
                    {both ? (
                      <>
                        <Th numeric className="@max-2xl:hidden">
                          {W.dueEmployee}
                        </Th>
                        <Th numeric className="@max-2xl:hidden">
                          {W.dueEmployer}
                        </Th>
                      </>
                    ) : null}
                    <Th numeric>{both ? W.dueSum : W.amount}</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageOf(list, page).map((l) => (
                    <tr key={l.employee}>
                      <Td className="font-semibold">{l.name}</Td>
                      <Td className="@max-xl:hidden">
                        {l.number ?? <span className="text-danger">{W.dueNoNumber}</span>}
                      </Td>
                      {counted ? (
                        <Td numeric className="@max-2xl:hidden">
                          {l.counted === null ? null : show.money(l.counted, currency)}
                        </Td>
                      ) : null}
                      {both ? (
                        <>
                          <Td numeric className="@max-2xl:hidden">
                            {show.money(l.own, currency)}
                          </Td>
                          <Td numeric className="@max-2xl:hidden">
                            {show.money(l.employer, currency)}
                          </Td>
                        </>
                      ) : null}
                      <Td numeric>{show.money(l.own + l.employer, currency)}</Td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <Td>{W.total(currency)}</Td>
                    <Td className="@max-xl:hidden" />
                    {counted ? <Td className="@max-2xl:hidden" /> : null}
                    {both ? (
                      <>
                        <Td numeric className="@max-2xl:hidden">
                          {show.money(due.employee_minor, currency)}
                        </Td>
                        <Td numeric className="@max-2xl:hidden">
                          {show.money(due.employer_minor, currency)}
                        </Td>
                      </>
                    ) : null}
                    <Td numeric>{show.money(due.amount_minor, currency)}</Td>
                  </tr>
                </tfoot>
              </Table>
            </TableScroll>
          ) : (
            <p className="text-muted">{W.dueListHidden}</p>
          )}
          {missing > 0 ? <p className="text-[15px] text-muted">{W.dueNoNumbers(missing)}</p> : null}
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <Card>
            <p className="border-b border-border px-4 py-4 sm:px-5">
              <span className="block text-sm text-muted">{W.owedOpen}</span>
              <span className="font-display text-[28px] leading-tight font-bold tabular-nums">
                {show.money(open, currency)}
              </span>
            </p>
            <dl className="grid gap-y-2.5 px-4 py-4 sm:px-5">
              {facts.map(([label, value]) =>
                value ? (
                  <div key={label} className="flex justify-between gap-4">
                    <dt className="text-muted">{label}</dt>
                    <dd className="text-right tabular-nums">{value}</dd>
                  </div>
                ) : null,
              )}
            </dl>
          </Card>
          <SideCard title={W.duePayments}>
            {payments.length === 0 ? (
              <p className="text-muted">{W.dueNoPayments}</p>
            ) : (
              <ul className="-my-1 divide-y divide-border">
                {payments.map((p) => (
                  <li key={p.entry_id} className="flex items-center justify-between gap-4 py-1">
                    <Link
                      href={`/transactions/${p.entry_id}`}
                      className="inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline underline-offset-[3px] hover:decoration-2"
                    >
                      {show.day(p.money_entries.entry_date)}
                    </Link>
                    <span className="tabular-nums">{show.money(p.amount_minor, currency)}</span>
                  </li>
                ))}
              </ul>
            )}
          </SideCard>
          <Link
            href={`/payroll/runs/${due.run_id}`}
            className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-[3px]"
          >
            {W.run(month)}
          </Link>
        </div>
      </div>
    </>
  );
}
