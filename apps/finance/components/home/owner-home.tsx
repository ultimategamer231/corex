import { currencyInfo } from "@corex/core/money-any";
import { Check, ArrowDownToLine, ArrowUpFromLine, FileText } from "lucide-react";
import Link from "next/link";
import type * as React from "react";
import { Card, CardHead } from "@/components/card";
import { Table, Td, Th } from "@/components/table";
import { loadAccounts } from "@/lib/finance";
import { type Business, getShow } from "@/lib/business";
import { resultWords } from "@/lib/report-request";
import { loadOwnerHome, loadWaitingWork } from "@/lib/home";
import { profitBy } from "@/lib/report/profit";
import { hasAnyRole, OWNER } from "@/lib/roles";
import { scaleFor } from "@/lib/scale";
import type { Session } from "@/lib/session";
import { numberStyle, roughly } from "@/lib/show";
import { words } from "@/words";
import { InOutChart } from "./in-out-chart";
import { ThreeSheets } from "./three-sheets";
import { Todo } from "./todo";
import { WhoOwes } from "./who-owes";
import { YouOwe } from "./you-owe";

const W = words.home;

const QUICK: { href: string; label: string; icon: React.ReactNode }[] = [
  { href: "/invoices/new", label: W.newInvoice, icon: <FileText /> },
  { href: "/transactions/new?type=income", label: W.moneyIn, icon: <ArrowDownToLine /> },
  { href: "/transactions/new?type=expense", label: W.moneyOut, icon: <ArrowUpFromLine /> },
  { href: "/invoices/pay", label: W.payment, icon: <Check /> },
];

/** Large keys to what is done most, first on every home page. */
export function Quick({ sells = true }: { sells?: boolean }) {
  return (
    <nav aria-label={W.quick}>
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {QUICK.filter((q) => sells || q.href.startsWith("/transactions")).map((q) => (
          <li key={q.href}>
            <Link
              href={q.href}
              className="shadow-card flex min-h-[62px] items-center gap-3 rounded-xl border border-border bg-background px-3 py-2.5 leading-tight font-semibold transition-[border-color,transform] duration-150 hover:border-primary active:scale-[0.985] sm:px-4"
            >
              <span
                aria-hidden="true"
                className="grid size-[38px] shrink-0 place-items-center rounded-lg bg-tint text-primary [&_svg]:size-5"
              >
                {q.icon}
              </span>
              {q.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The month before a month: "2026-10-01" for "2026-11-01". */
const before = (month: string) => {
  const d = new Date(`${month}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 10);
};
const lastDay = (month: string) => {
  const d = new Date(`${month}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1, 0);
  return d.toISOString().slice(0, 10);
};

export async function OwnerHomePage({
  session,
  business,
}: {
  session: Session;
  business: Business;
}) {
  const { supabase, member } = session;
  const currency = business.main_currency;
  const [show, accounts, home, work] = await Promise.all([
    getShow(),
    loadAccounts(supabase),
    loadOwnerHome(),
    loadWaitingWork(),
  ]);

  // Profit of the last whole month beside the one before it.
  const month = before(`${home.today.slice(0, 7)}-01`);
  const earlier = before(month);
  const lines = await profitBy(
    supabase,
    { from: earlier, to: lastDay(month) },
    ["month"],
    business.report_basis,
  );
  const profitOf = (m: string) =>
    lines
      .filter((l) => l.month?.slice(0, 7) === m.slice(0, 7))
      .reduce((sum, l) => sum + (l.type === "income" ? l.amount : -l.amount), 0);
  const [profit, last] = [profitOf(month), profitOf(earlier)];

  const { decimals } = currencyInfo(currency);
  const style = numberStyle(business.country);
  const { top, steps } = scaleFor(Math.max(...home.months.flatMap((m) => [m.in, m.out])));
  const moved = home.months.some((m) => m.in > 0 || m.out > 0);
  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <ThreeSheets accounts={accounts} home={home} currency={currency} show={show} />
      <Quick />
      <div className="grid items-start gap-4 sm:gap-5 xl:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4 sm:gap-5">
          <Card aria-labelledby="in-out-title">
            <CardHead id="in-out-title" title={W.inOut} />
            <div className="px-4 pb-4 sm:px-6">
              {moved ? (
                <>
                  <InOutChart
                    top={top}
                    lines={steps.map((at) => ({ at, text: roughly(at, decimals, style) }))}
                    months={home.months.map((m, i) => ({
                      key: m.month,
                      short: show.shortMonth(m.month),
                      long: show.month(m.month),
                      in: m.in,
                      out: m.out,
                      inText: show.money(m.in, currency),
                      outText: show.money(m.out, currency),
                      running: i === home.months.length - 1,
                    }))}
                  />
                  <details>
                    <summary className="flex min-h-11 w-fit cursor-pointer items-center font-medium text-primary underline underline-offset-[3px]">
                      {W.asTable}
                    </summary>
                    <Table className="mb-3">
                      <thead>
                        <tr>
                          <Th>{W.month}</Th>
                          <Th numeric>{W.in}</Th>
                          <Th numeric>{W.out}</Th>
                        </tr>
                      </thead>
                      <tbody>
                        {home.months.map((m) => (
                          <tr key={m.month}>
                            <Td>{show.month(m.month)}</Td>
                            <Td numeric>{show.money(m.in, currency)}</Td>
                            <Td numeric>{show.money(m.out, currency)}</Td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  </details>
                </>
              ) : (
                <p className="pb-1 text-muted">{W.inOutNone}</p>
              )}
              {lines.length > 0 ? (
                <div className="border-t border-border pt-4">
                  <p className="flex flex-wrap items-baseline gap-x-2.5">
                    {W.resultIn(
                      resultWords(business.kind)[profit < 0 ? "bad" : "good"],
                      show.monthName(month),
                    )}
                    <span className="font-display text-[22px] font-bold">
                      {show.money(Math.abs(profit), currency)}
                    </span>
                  </p>
                  <p className="text-[15px] text-muted">
                    {profit === last
                      ? W.same(show.monthName(earlier))
                      : (profit > last ? W.more : W.less)(
                          show.money(Math.abs(profit - last), currency),
                          show.monthName(earlier),
                        )}{" "}
                    <Link
                      href={`/reports/profit?period=own&from=${month}&to=${lastDay(month)}&compare=before`}
                      className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-[3px]"
                    >
                      {W.seeWhy}
                    </Link>
                  </p>
                </div>
              ) : null}
            </div>
          </Card>
          <YouOwe home={home} currency={currency} show={show} />
        </div>
        <div className="flex min-w-0 flex-col gap-4 sm:gap-5">
          <Todo
            title={W.todo}
            work={work}
            owner={hasAnyRole(member.roles, OWNER)}
            head={member.roles.includes("owner")}
            currency={currency}
            show={show}
            today={home.today}
          />
          <WhoOwes home={home} currency={currency} show={show} />
        </div>
      </div>
    </div>
  );
}
