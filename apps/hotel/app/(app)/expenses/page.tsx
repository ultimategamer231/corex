import { ConfirmAction } from "@corex/product/components/confirm-action";
import { money } from "@corex/product/format";
import { rows, selectAll } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import { ChevronLeft, ChevronRight, Plus, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { Facts, Lines } from "@/components/bits";
import { FormDialog } from "@/components/form-dialog";
import { Cell, Head, HotelTable, WIDE } from "@/components/table";
import { type ExpenseKind, expenseName, EXPENSES } from "@/lib/cash";
import { addDays, monthYear, shortDay } from "@/lib/days";
import { CURRENCY_NAMES, methodName, METHODS } from "@/lib/money";
import { DESK, OFFICE } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { staffNames } from "@/lib/staff";
import { getToday } from "@/lib/today";
import { askExpense, correctExpense, decideExpense, payExpense } from "./actions";

export const metadata: Metadata = { title: "Expenses" };

const firstOf = (day: string) => `${day.slice(0, 7)}-01`;

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const { supabase, member } = await requireRoles(DESK);
  const office = memberHas(member, OFFICE);
  const today = await getToday();
  const { month } = await searchParams;
  const from = month && /^20\d\d-(0[1-9]|1[0-2])$/.test(month) ? `${month}-01` : firstOf(today);
  const next = firstOf(addDays(from, 32));
  const before = firstOf(addDays(from, -1));
  const [open, paid, nameOf] = await Promise.all([
    supabase
      .from("expenses")
      .select("*")
      .in("state", ["waiting", "approved"])
      .order("asked_at")
      .limit(200)
      .then(rows),
    selectAll((a, b) =>
      supabase
        .from("expenses")
        .select("*")
        .or(
          `and(day.gte.${from},day.lt.${next}),and(state.eq.refused,asked_day.gte.${from},asked_day.lt.${next})`,
        )
        .order("asked_at", { ascending: false })
        .order("id")
        .range(a, b),
    ),
    staffNames(supabase),
  ]);
  const back = new Set(paid.flatMap((e) => (e.reverses_id ? [e.reverses_id] : [])));
  const sums = (["USD", "LRD"] as const).map((c) => {
    const mine = paid.filter((e) => e.state === "paid" && e.currency === c);
    return {
      currency: c,
      total: mine.reduce((t, e) => t + e.amount_minor, 0),
      kinds: (Object.keys(EXPENSES) as ExpenseKind[])
        .map((k) => ({
          kind: k,
          sum: mine.filter((e) => e.kind === k).reduce((t, e) => t + e.amount_minor, 0),
        }))
        .filter((k) => k.sum !== 0)
        .sort((a, b) => b.sum - a.sum),
      any: mine.length > 0,
    };
  });
  const waiting = open.filter((e) => e.state === "waiting");
  const approved = open.filter((e) => e.state === "approved");
  type Expense = (typeof open)[number];
  const what = (e: Expense) => (
    <div className="min-w-0">
      <p className="font-semibold wrap-anywhere">
        {e.what}, {money(e.amount_minor, e.currency)}
      </p>
      {e.detail ? <p className="text-[15px] wrap-anywhere text-ink-soft">{e.detail}</p> : null}
      <p className="text-sm text-muted">
        {expenseName(e.kind)}, {methodName(e.method).toLowerCase()}. {nameOf(e.asked_by)},{" "}
        {shortDay(e.asked_day)}
      </p>
    </div>
  );
  return (
    <>
      <PageHeader
        title="Expenses"
        description="One person asks, another approves, then it is paid"
        actions={
          <FormDialog
            variant="accent"
            trigger={
              <>
                <Plus aria-hidden="true" />
                Ask for an expense
              </>
            }
            title="Ask for an expense"
            description="Somebody else says yes or no before the money leaves the box."
            action={askExpense}
            submit="Ask"
          >
            <FormField name="what" label="What for?" required>
              <Input maxLength={200} autoComplete="off" />
            </FormField>
            <div className="grid grid-cols-2 gap-4">
              <FormField name="amount" label="Amount" required>
                <Input inputMode="decimal" autoComplete="off" />
              </FormField>
              <FormField name="currency" label="Currency">
                <Select defaultValue="USD">
                  {Object.entries(CURRENCY_NAMES).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField name="kind" label="Kind">
                <Select defaultValue="other">
                  {Object.entries(EXPENSES).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField name="method" label="Paid from">
                <Select defaultValue="cash">
                  {Object.entries(METHODS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {key === "cash" ? "Cash box" : label}
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>
            <FormField
              name="detail"
              label="How much and why"
              hint="For example 40 gallons at US$4.50"
            >
              <Input maxLength={500} autoComplete="off" />
            </FormField>
          </FormDialog>
        }
      />
      <div className="flex flex-col gap-6">
        {waiting.length > 0 ? (
          <Panel id="waiting" title="Waiting for an answer">
            <Lines>
              {waiting.map((e) => (
                <li
                  key={e.id}
                  className="flex flex-col justify-between gap-3 py-4 md:flex-row md:items-center"
                >
                  {what(e)}
                  {!office || e.asked_by === member.userId ? (
                    <Badge variant="warning" className="shrink-0 self-start md:self-center">
                      {e.asked_by === member.userId ? "Somebody else decides" : "Waiting"}
                    </Badge>
                  ) : (
                    <div className="flex shrink-0 flex-wrap items-start gap-2">
                      <ActionForm action={decideExpense} className="gap-2 md:max-w-64">
                        <input type="hidden" name="id" value={e.id} />
                        <input type="hidden" name="approve" value="true" />
                        <SubmitButton size="sm">
                          Approve<span className="sr-only"> {e.what}</span>
                        </SubmitButton>
                      </ActionForm>
                      <ConfirmAction
                        action={decideExpense}
                        fields={{ id: e.id }}
                        triggerLabel={
                          <>
                            Refuse<span className="sr-only"> {e.what}</span>
                          </>
                        }
                        title="Refuse this expense?"
                        description="The person who asked reads your answer."
                        reasonLabel="Why not?"
                        confirmLabel="Refuse"
                      />
                    </div>
                  )}
                </li>
              ))}
            </Lines>
          </Panel>
        ) : null}
        {approved.length > 0 ? (
          <Panel
            id="approved"
            title="Approved, not paid yet"
            caption="Press when the money leaves the box or the account"
          >
            <Lines>
              {approved.map((e) => (
                <li
                  key={e.id}
                  className="flex flex-col justify-between gap-3 py-4 md:flex-row md:items-center"
                >
                  {what(e)}
                  <ActionForm action={payExpense} className="shrink-0 gap-2">
                    <input type="hidden" name="id" value={e.id} />
                    <SubmitButton size="sm">
                      It is paid<span className="sr-only"> {e.what}</span>
                    </SubmitButton>
                  </ActionForm>
                </li>
              ))}
            </Lines>
          </Panel>
        ) : null}
        <nav aria-label="Month" className="flex items-center gap-2">
          <Link
            href={`/expenses?month=${before.slice(0, 7)}`}
            aria-label={monthYear(before)}
            className={buttonVariants({ variant: "secondary", size: "icon" })}
          >
            <ChevronLeft aria-hidden="true" />
          </Link>
          <h2 className="px-1 text-lg font-bold">{monthYear(from)}</h2>
          {from < firstOf(today) ? (
            <Link
              href={`/expenses?month=${next.slice(0, 7)}`}
              aria-label={monthYear(next)}
              className={buttonVariants({ variant: "secondary", size: "icon" })}
            >
              <ChevronRight aria-hidden="true" />
            </Link>
          ) : null}
        </nav>
        {paid.length === 0 ? (
          <EmptyState
            icon={<Wallet />}
            title="Nothing paid in this month"
            description="An expense appears here when it was paid."
          />
        ) : (
          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
            <HotelTable label="Expenses of the month">
              <Head
                columns={[
                  "What for",
                  { label: "Day", wide: true },
                  { label: "Amount", right: true },
                  { label: "Actions", hidden: true },
                ]}
              />
              <tbody>
                {paid.map((e) => (
                  <tr
                    key={e.id}
                    className={
                      e.state === "refused" || e.reverses_id || back.has(e.id)
                        ? "text-ink-soft"
                        : undefined
                    }
                  >
                    <Cell className="min-w-44">
                      <span className="font-semibold wrap-anywhere">
                        {e.reverses_id ? "Taken back: " : ""}
                        {e.what}
                      </span>{" "}
                      {e.state === "refused" ? <Badge variant="danger">Refused</Badge> : null}
                      <span className="block text-sm text-muted">
                        <span className="md:hidden">{shortDay(e.day ?? e.asked_day)}. </span>
                        {expenseName(e.kind)}, asked by {nameOf(e.asked_by)}
                        {e.decided_by && !e.reverses_id
                          ? `, ${e.state === "refused" ? "refused" : "approved"} by ${nameOf(e.decided_by)}`
                          : ""}
                        {e.decided_note ? `: ${e.decided_note}` : ""}
                        {e.reverses_id && e.detail ? `. ${e.detail}` : ""}
                      </span>
                    </Cell>
                    <Cell className={`whitespace-nowrap ${WIDE}`}>
                      {shortDay(e.day ?? e.asked_day)}
                    </Cell>
                    <Cell right className="font-semibold whitespace-nowrap">
                      {money(e.amount_minor, e.currency)}
                    </Cell>
                    <Cell className="text-right">
                      {office &&
                      e.state === "paid" &&
                      !e.reverses_id &&
                      !back.has(e.id) &&
                      e.paid_by !== member.userId ? (
                        <ConfirmAction
                          action={correctExpense}
                          fields={{ id: e.id }}
                          triggerVariant="ghost"
                          triggerLabel={
                            <>
                              Take back<span className="sr-only"> {e.what}</span>
                            </>
                          }
                          title={`Take back "${e.what}"?`}
                          description="When it was written down wrong, or the money came back. Both lines stay."
                          reasonLabel="Why?"
                          confirmLabel="Take back"
                        />
                      ) : null}
                    </Cell>
                  </tr>
                ))}
              </tbody>
            </HotelTable>
            <div className="flex flex-col gap-6">
              {sums
                .filter((s) => s.any)
                .map((s) => (
                  <Panel
                    key={s.currency}
                    id={`sum-${s.currency.toLowerCase()}`}
                    title={`Paid in ${CURRENCY_NAMES[s.currency]}`}
                  >
                    <Facts
                      rows={[
                        ...s.kinds.map((k): [string, string] => [
                          expenseName(k.kind),
                          money(k.sum, s.currency),
                        ]),
                        [
                          "Together",
                          <span key="t" className="font-display text-xl font-bold">
                            {money(s.total, s.currency)}
                          </span>,
                        ],
                      ]}
                    />
                  </Panel>
                ))}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
