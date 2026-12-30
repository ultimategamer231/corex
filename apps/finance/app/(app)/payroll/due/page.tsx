import { todayIso } from "@corex/product/format";
import { selectAll } from "@corex/product/queries";
import type { Metadata } from "next";
import Link from "next/link";
import { CardHead } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PartNote } from "@/components/part-note";
import { PayrollTabs } from "@/components/payroll/tabs";
import { NothingYet } from "@/components/selling/list";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getShow } from "@/lib/business";
import { getSettings } from "@/lib/org";
import { pageFrom, pageOf } from "@/lib/pages";
import { dueState, openOfDue } from "@/lib/pay-rules";
import { requirePayroll } from "@/lib/payroll-access";
import { pageHref } from "@/lib/read-page";
import { words } from "@/words";

const W = words.payroll;
export const metadata: Metadata = { title: W.due };
type Props = { searchParams: Promise<{ page?: string; paid?: string }> };

/** What was kept back from salaries and belongs to somebody else, until it is paid (FIN-51). */
export default async function DuesPage({ searchParams }: Props) {
  const access = await requirePayroll();
  const { supabase, only } = access;
  const [show, settings, params, all] = await Promise.all([
    getShow(),
    getSettings(),
    searchParams,
    selectAll((from, to) =>
      supabase
        .from("payroll_dues")
        .select(
          "id, name, authority, currency, amount_minor, paid_minor, due_on, payroll_runs(period_month)",
        )
        .eq("status", "open")
        .neq("kind", "net")
        .order("id")
        .range(from, to),
    ),
  ]);
  const today = todayIso(settings.timezone);
  type Row = (typeof all)[number];
  const month = (d: Row) => d.payroll_runs.period_month;
  // The oldest first of what waits, the newest first of what is paid.
  const open = all
    .filter((d) => openOfDue(d) !== 0)
    .sort(
      (a, b) =>
        month(a).localeCompare(month(b)) ||
        a.name.localeCompare(b.name) ||
        b.currency.localeCompare(a.currency),
    );
  const paid = all
    .filter((d) => openOfDue(d) === 0)
    .sort(
      (a, b) =>
        month(b).localeCompare(month(a)) ||
        a.name.localeCompare(b.name) ||
        b.currency.localeCompare(a.currency),
    );
  const [page, paidPage] = [pageFrom(params.page), pageFrom(params.paid)];
  const table = (title: string, list: Row[], at: number, hrefFor: (page: number) => string) => (
    <TableScroll
      label={title}
      head={<CardHead id={title === W.due ? "open" : "paid"} title={title} line />}
      foot={<Pages label={title} page={at} total={list.length} hrefFor={hrefFor} />}
    >
      <Table>
        <thead>
          <tr>
            <Th>{W.dueFor}</Th>
            <Th className="@max-xl:hidden">{W.owedDue}</Th>
            <Th className="@max-md:hidden">{W.state}</Th>
            <Th numeric className="@max-2xl:hidden">
              {W.dueWhole}
            </Th>
            <Th numeric>{title === W.due ? W.owedOpen : W.owedAll}</Th>
          </tr>
        </thead>
        <tbody>
          {pageOf(list, at).map((d) => {
            const state = dueState(d, today);
            return (
              <tr key={d.id}>
                <Td className="py-1">
                  <Link
                    href={`/payroll/due/${d.id}`}
                    className="inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline underline-offset-[3px] hover:decoration-2"
                  >
                    {W.dueName(d.name, show.month(month(d)))}
                  </Link>
                  {d.authority ? (
                    <span className="block text-sm text-muted">{d.authority}</span>
                  ) : null}
                </Td>
                <Td className="@max-xl:hidden">{d.due_on ? show.day(d.due_on) : null}</Td>
                <Td className="@max-md:hidden">
                  <State look={state.look}>{state.text}</State>
                </Td>
                <Td numeric className="@max-2xl:hidden">
                  {show.money(d.amount_minor, d.currency)}
                </Td>
                <Td numeric className="font-semibold">
                  {show.money(title === W.due ? openOfDue(d) : d.paid_minor, d.currency)}
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </TableScroll>
  );
  return (
    <>
      <PageHeader title={W.due} description={W.dueAbout} />
      <PayrollTabs here="/payroll/due" access={access} />
      {only ? <PartNote part="payroll" /> : null}
      <div className="flex flex-col gap-6">
        {open.length === 0 ? (
          <NothingYet title={W.noDue} about={W.noDueAbout} />
        ) : (
          table(W.due, open, page, pageHref("/payroll/due", { paid: params.paid }))
        )}
        {paid.length > 0
          ? table(
              W.owedAll,
              paid,
              paidPage,
              pageHref("/payroll/due", { page: params.page }, { name: "paid" }),
            )
          : null}
      </div>
    </>
  );
}
