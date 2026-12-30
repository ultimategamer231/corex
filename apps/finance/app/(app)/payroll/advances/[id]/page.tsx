import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type * as React from "react";
import { cancelEntry } from "@/app/(app)/transactions/actions";
import { ConfirmAction } from "@/components/action-form";
import { Card, CardHead } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { ChangeLoan, TakeLoanBack } from "@/components/payroll/loan-forms";
import { LOAN_LOOK } from "@/components/payroll/loan-table";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getShow } from "@/lib/business";
import { loadFormBasics, loadPlaces, typed } from "@/lib/money-forms";
import { pageFrom, pageOf } from "@/lib/pages";
import { requirePayroll } from "@/lib/payroll-access";
import { pageHref } from "@/lib/read-page";
import { words } from "@/words";

const W = words.payroll;
export const metadata: Metadata = { title: W.advances };

const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline underline-offset-[3px] hover:decoration-2";
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ page?: string }> };

/** One advance or loan, and each part of it that came back (FIN-51). */
export default async function AdvancePage({ params, searchParams }: Props) {
  const { supabase, change } = await requirePayroll({ single: true });
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const page = pageFrom((await searchParams).page);
  const [loan, steps, show, basics, places] = await Promise.all([
    supabase
      .from("staff_loans")
      .select("*, employees(first_name, last_name)")
      .eq("id", id)
      .maybeSingle()
      .then(rows),
    supabase
      .from("staff_loan_steps")
      .select("id, day, amount_minor, entry_id, run_id, payroll_runs(period_month)")
      .eq("loan_id", id)
      .eq("status", "posted")
      .order("day", { ascending: false })
      .order("id")
      .limit(1000)
      .then(rows),
    getShow(),
    loadFormBasics(),
    change ? loadPlaces(supabase, true) : [],
  ]);
  if (!loan) notFound();
  const { currency } = loan;
  const state = loan.status as keyof typeof LOAN_LOOK;
  const open = Number(loan.amount_minor) - Number(loan.back_minor);
  const facts: [string, React.ReactNode][] = [
    [W.given, show.day(loan.given_on)],
    [W.amount, show.money(loan.amount_minor, currency)],
    [W.advanceBack, show.money(loan.back_minor, currency)],
    [W.giveMonthly, show.money(loan.monthly_minor, currency)],
    [W.giveFirst, show.month(loan.first_month)],
    [W.giveNote, loan.note],
  ];
  const name = `${loan.employees.first_name} ${loan.employees.last_name}`;
  return (
    <>
      <PageHeader
        title={loan.kind === "loan" ? W.loan(name) : W.advance(name)}
        back={{ href: "/payroll/advances", label: W.advances }}
        sign={<State look={LOAN_LOOK[state]}>{W.advanceState[state]}</State>}
        actions={
          change && state !== "void" ? (
            <>
              {state === "open" ? (
                <>
                  <TakeLoanBack
                    loan={id}
                    open={typed(open, currency, basics.country)}
                    currency={currency}
                    places={places.filter((p) => p.currency === currency)}
                    main={basics.main}
                    today={basics.today}
                  />
                  <ChangeLoan
                    id={id}
                    currency={currency}
                    monthly={typed(Number(loan.monthly_minor), currency, basics.country)}
                    month={basics.today.slice(0, 7)}
                  />
                </>
              ) : null}
              {Number(loan.back_minor) === 0 ? (
                <ConfirmAction
                  action={cancelEntry}
                  fields={{ id }}
                  triggerLabel={words.money.cancel}
                  triggerSize="md"
                  title={words.money.cancelAsk}
                  description={words.money.cancelAbout}
                  confirmLabel={words.money.cancel}
                  reasonLabel={words.money.reason}
                />
              ) : null}
            </>
          ) : null
        }
      />
      <div className="flex max-w-3xl flex-col gap-5">
        <Card>
          <p className="border-b border-border px-4 py-4 sm:px-6">
            <span className="block text-sm text-muted">{W.advanceOpen}</span>
            <span className="font-display text-[34px] leading-tight font-bold tabular-nums">
              {show.money(state === "void" ? 0 : open, currency)}
            </span>
          </p>
          <dl className="grid gap-x-6 gap-y-3 px-4 py-4 sm:grid-cols-[13rem_1fr] sm:px-6">
            {facts.map(([label, value]) =>
              value ? (
                <div key={label} className="contents">
                  <dt className="text-muted max-sm:-mb-2.5 max-sm:text-sm">{label}</dt>
                  <dd className="min-w-0 break-words">{value}</dd>
                </div>
              ) : null,
            )}
          </dl>
        </Card>
        <TableScroll
          label={W.advanceSteps}
          head={<CardHead id="steps" title={W.advanceSteps} line />}
          foot={
            <Pages
              label={W.advanceSteps}
              page={page}
              total={steps.length}
              hrefFor={pageHref(`/payroll/advances/${id}`, {})}
            />
          }
        >
          {steps.length === 0 ? (
            <p className="px-4 py-5 text-muted sm:px-6">{W.advanceNoSteps}</p>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>{words.money.date}</Th>
                  <Th>{W.onlyKind}</Th>
                  <Th numeric>{W.amount}</Th>
                </tr>
              </thead>
              <tbody>
                {pageOf(steps, page).map((s) => (
                  <tr key={s.id}>
                    <Td>{show.day(s.day)}</Td>
                    <Td className="py-0">
                      <Link
                        href={
                          s.run_id ? `/payroll/runs/${s.run_id}` : `/transactions/${s.entry_id}`
                        }
                        className={link}
                      >
                        {s.payroll_runs
                          ? W.advancePayslip(show.month(s.payroll_runs.period_month))
                          : W.advanceMoney}
                      </Link>
                    </Td>
                    <Td numeric>{show.money(s.amount_minor, currency)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </TableScroll>
        <Link href={`/transactions/${id}`} className={link}>
          {W.advanceEntry}
        </Link>
      </div>
    </>
  );
}
