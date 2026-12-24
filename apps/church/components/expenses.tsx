import { date, money, todayIso } from "@corex/product/format";
import { rows, selectAll } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { Button } from "@corex/ui/components/button";
import { CardList, CardListItem } from "@corex/ui/components/card-list";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { ChevronLeft, ChevronRight, FileSpreadsheet, Plus, Receipt } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { askExpense } from "@/app/(app)/expenses/actions";
import { FormField } from "@/components/action-form";
import { BranchField } from "@/components/branch-field";
import { ExpensePanel } from "@/components/expense-panel";
import { FormDialog } from "@/components/form-dialog";
import { TypeAndAmount } from "@/components/giving-parts";
import { ReceiptPhoto } from "@/components/receipt-photo";
import { getBranches } from "@/lib/branches";
import { demoInstance } from "@/lib/demo";
import { shortDay } from "@/lib/door";
import { monthExpenses } from "@/lib/expense-data";
import { CURRENCY_NAME, inOrder } from "@/lib/giving";
import { moneyAccess } from "@/lib/giving-access";
import { givingTypes } from "@/lib/giving-data";
import { getSettings } from "@/lib/org";
import {
  type Expense,
  expenseDay,
  expenseState,
  monthDays,
  monthFrom,
  monthTitle,
  moveMonth,
} from "@/lib/spending";

/** The expenses of a month, with one of them open beside the list. */
export async function Expenses({
  month: wanted,
  open,
  photoFailed = false,
}: {
  month: string | undefined;
  open?: string;
  photoFailed?: boolean;
}) {
  const access = await moneyAccess();
  const { supabase } = access;
  const [settings, branches, types] = await Promise.all([
    getSettings(),
    getBranches(),
    givingTypes(supabase),
  ]);
  const today = todayIso(settings.timezone);
  const chosen = open
    ? ((rows(await supabase.rpc("expense_list", { p_id: open })).at(0) ?? null) as Expense | null)
    : null;
  if (open && !chosen) notFound();
  // An open one belongs to this month's list, a finished one to its own month.
  const isOpen = chosen?.status === "waiting" || chosen?.status === "approved";
  const month = monthFrom(
    wanted ?? (chosen && !isOpen ? expenseDay(chosen).slice(0, 7) : undefined),
    today,
  );
  const now = month === today.slice(0, 7);
  const { from, until } = monthDays(month);
  const range = {
    p_branch: (branches.current?.id ?? null) as string,
    p_from: from,
    p_until: until,
  };
  const [list, came, went, departments] = await Promise.all([
    monthExpenses(supabase, month, now),
    selectAll((start, end) =>
      supabase
        .rpc("giving_totals", range)
        .order("type_id")
        .order("currency")
        .order("method")
        .range(start, end),
    ),
    selectAll((start, end) =>
      supabase.rpc("expense_totals", range).order("type_id").order("currency").range(start, end),
    ),
    supabase
      .from("departments")
      .select("id, name, branch_id")
      .eq("active", true)
      .order("name")
      .order("id")
      .then(rows),
  ]);
  const who = { approver: access.approver, treasurer: access.treasurer };
  // With nothing chosen, a computer shows the first one that waits for this person.
  const mine = list.find((e) =>
    e.status === "waiting" ? who.approver && !e.mine : e.status === "approved" && who.treasurer,
  );
  const shown = chosen ?? mine ?? null;
  const currencies = inOrder(settings.enabledCurrencies);
  const sum = (all: { currency: string; amount_minor: number }[], currency: string) =>
    all.filter((t) => t.currency === currency).reduce((n, t) => n + t.amount_minor, 0);
  const monthHref = (m: string) => (m === today.slice(0, 7) ? "/expenses" : `/expenses?month=${m}`);
  const href = (e: Expense) => `/expenses/${e.id}${now ? "" : `?month=${month}`}`;
  const badge = (e: Expense) => {
    const state = expenseState(e, who);
    return <Badge variant={state.tone}>{state.label}</Badge>;
  };
  const amount = (e: Expense) => money(e.paid_minor ?? e.amount_minor, e.currency);
  const showBranch = branches.several && !branches.current;
  const under = (e: Expense) =>
    [e.department, showBranch ? branches.all.find((b) => b.id === e.branch_id)?.name : null]
      .filter(Boolean)
      .join(", ");
  const demo = demoInstance() !== null;
  return (
    <>
      <div className={chosen ? "max-lg:hidden" : undefined}>
        <PageHeader
          title="Expenses"
          description="One person asks, a pastor approves, then it is paid."
          actions={
            <>
              <Button asChild variant="secondary">
                <a href={`/expenses/export?month=${month}`} download>
                  <FileSpreadsheet aria-hidden="true" />
                  Download for Excel
                </a>
              </Button>
              <FormDialog
                trigger={
                  <>
                    <Plus aria-hidden="true" />
                    Ask for an expense
                  </>
                }
                variant={shown && who.approver ? "primary" : "accent"}
                title="Ask for an expense"
                description="Somebody else approves it before anything is paid."
                action={askExpense}
                submit="Ask"
              >
                <input type="hidden" name="id" value={randomUUID()} />
                <FormField name="what" label="What for" hint="For example Generator fuel" required>
                  <Input maxLength={80} autoComplete="off" />
                </FormField>
                <TypeAndAmount
                  types={types}
                  currencies={currencies}
                  label="Paid from"
                  chosen={types.find((t) => t.active && t.name === "Offering")?.id}
                />
                <BranchField branches={branches} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField name="department" label="Department">
                    <Select defaultValue="">
                      <option value="">None</option>
                      {departments
                        .filter((d) => !branches.current || d.branch_id === branches.current.id)
                        .map((d) => (
                          <option key={d.id} value={d.id}>
                            {showBranch
                              ? `${d.name}, ${branches.all.find((b) => b.id === d.branch_id)?.name ?? ""}`
                              : d.name}
                          </option>
                        ))}
                    </Select>
                  </FormField>
                  <FormField name="needed" label="Needed on">
                    <Input type="date" />
                  </FormField>
                </div>
                <FormField name="detail" label="Anything the pastor should know">
                  <Input maxLength={300} autoComplete="off" />
                </FormField>
                <ReceiptPhoto demo={demo} />
              </FormDialog>
            </>
          }
        />
        <nav aria-label="Month" className="mb-5 flex items-center gap-2">
          <Button asChild variant="secondary" size="icon">
            <Link href={monthHref(moveMonth(month, -1))} aria-label="The month before">
              <ChevronLeft aria-hidden="true" />
            </Link>
          </Button>
          <h2 className="min-w-40 text-center text-lg font-bold">{monthTitle(month)}</h2>
          {now ? null : (
            <Button asChild variant="secondary" size="icon">
              <Link href={monthHref(moveMonth(month, 1))} aria-label="The next month">
                <ChevronRight aria-hidden="true" />
              </Link>
            </Button>
          )}
        </nav>
        <div className="mb-5 grid gap-4 md:grid-cols-2">
          {currencies.map((c) => (
            <section
              key={c}
              aria-label={CURRENCY_NAME[c]}
              className="@container rounded-xl border border-border bg-background p-5"
            >
              <h3 className="mb-3 font-semibold text-ink-soft">{CURRENCY_NAME[c]}</h3>
              <dl className="grid gap-x-4 gap-y-2 @[26rem]:grid-cols-3">
                {(
                  [
                    ["Came in", sum(came, c), ""],
                    ["Went out", sum(went, c), ""],
                    ["Left of this month", sum(came, c) - sum(went, c), "text-primary"],
                  ] as const
                ).map(([label, value, tone]) => (
                  <div
                    key={label}
                    className="flex items-baseline justify-between gap-3 @[26rem]:block"
                  >
                    <dt className="text-sm text-ink-soft">{label}</dt>
                    <dd
                      className={`font-display text-lg font-bold whitespace-nowrap tabular-nums ${tone}`}
                    >
                      {money(value, c)}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
      <div
        className={
          shown ? "grid items-start gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]" : undefined
        }
      >
        <div className={chosen ? "min-w-0 max-lg:hidden" : "min-w-0"}>
          {list.length === 0 ? (
            <EmptyState
              icon={<Receipt />}
              title={`No expenses in ${monthTitle(month)}`}
              description="What somebody asks for appears here, until it is approved and paid."
            />
          ) : (
            <>
              <TableScroll label="Expenses" className="hidden md:block">
                <Table>
                  <thead>
                    <tr>
                      <Th>What for</Th>
                      <Th>Date</Th>
                      <Th className="text-right">Amount</Th>
                      <Th>Status</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((e) => (
                      <tr key={e.id} className={e.id === shown?.id ? "lg:bg-tint" : undefined}>
                        <Td>
                          <Link
                            href={href(e)}
                            scroll={false}
                            aria-current={e.id === chosen?.id ? "page" : undefined}
                            className="inline-flex min-h-11 flex-col justify-center underline-offset-4 hover:underline"
                          >
                            <span className="font-semibold">{e.what}</span>
                            {under(e) ? (
                              <span className="text-sm text-ink-soft">{under(e)}</span>
                            ) : null}
                          </Link>
                        </Td>
                        <Td className="whitespace-nowrap">{shortDay(expenseDay(e))}</Td>
                        <Td className="text-right font-semibold whitespace-nowrap tabular-nums">
                          {amount(e)}
                        </Td>
                        <Td>{badge(e)}</Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </TableScroll>
              <CardList label="Expenses">
                {list.map((e) => (
                  <CardListItem
                    key={e.id}
                    title={
                      <Link
                        href={href(e)}
                        className="inline-flex min-h-11 items-center font-semibold text-primary"
                      >
                        {e.what}
                      </Link>
                    }
                    badge={badge(e)}
                  >
                    <span className="font-semibold text-ink tabular-nums">{amount(e)}</span>
                    <span>{[shortDay(expenseDay(e)), under(e)].filter(Boolean).join(", ")}</span>
                  </CardListItem>
                ))}
              </CardList>
            </>
          )}
        </div>
        {shown ? (
          <div className={chosen ? undefined : "max-lg:hidden"}>
            <ExpensePanel
              expense={shown}
              access={access}
              today={today}
              timezone={settings.timezone}
              demo={demo}
              back={monthHref(month)}
              photoFailed={photoFailed}
              decidedOn={shown.decided_at ? date(shown.decided_at, settings.timezone) : null}
            />
          </div>
        ) : null}
      </div>
    </>
  );
}
