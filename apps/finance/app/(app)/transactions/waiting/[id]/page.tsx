import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type * as React from "react";
import { z } from "zod";
import { ConfirmAction } from "@/components/action-form";
import { Card } from "@/components/card";
import { ExpenseState, link } from "@/components/money/large";
import { PhotoList } from "@/components/money/photo-list";
import { PageHeader } from "@/components/page-head";
import { OnePress } from "@/components/selling/side";
import { getBusiness, getShow } from "@/lib/business";
import { isClosed, loadMonths, momentText } from "@/lib/closing";
import { billName } from "@/lib/doc-state";
import type { Method } from "@/lib/document";
import { signedFiles } from "@/lib/files";
import { monthStart } from "@/lib/report/period";
import { RECORDERS } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import type { FinanceDb } from "@/lib/supabase";
import { words } from "@/words";
import { agreeToExpense, declineExpense } from "../../actions";

const W = words.approvals;
export const metadata: Metadata = { title: W.one };
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string }> };

/** What the form sent, as far as this page shows it. */
const payloadOf = z.object({
  parts: z.array(z.object({ account: z.uuid(), amount: z.number() })).nullish(),
  amount: z.number().nullish(),
  uses: z.array(z.object({ bill: z.uuid(), amount: z.number() })).nullish(),
  files: z.array(z.uuid()).nullish(),
  tax: z.uuid().nullish(),
  employee: z.uuid().nullish(),
  loan: z.uuid().nullish(),
  to_account: z.uuid().nullish(),
  to_amount: z.number().nullish(),
  fee: z.number().nullish(),
  interest: z.number().nullish(),
  method: z.string().nullish(),
  reference: z.string().nullish(),
  reason: z.string().nullish(),
  note: z.string().nullish(),
});
type Payload = z.infer<typeof payloadOf>;

/** One large expense: everything somebody has to know before they agree to it (FIN-52). */
export default async function WaitingExpensePage({ params, searchParams }: Props) {
  const { supabase, member } = await requireRoles([...RECORDERS, "auditor"]);
  const [{ id }, { done }, show, business] = await Promise.all([
    params,
    searchParams,
    getShow(),
    getBusiness(),
  ]);
  if (!isUuid(id)) notFound();
  const [q, may, rule] = await Promise.all([
    supabase
      .from("expense_requests")
      .select(
        "id, kind, payload, replaces_id, entry_date, currency, amount_minor, base_minor, limit_minor, memo, state, asked_by, asked_name, asked_at, decided_name, decided_at, decided_alone, answer, contact_id, accounts(name), counterparties(name)",
      )
      .eq("id", id)
      .maybeSingle()
      .then(rows),
    supabase.rpc("may_approve").then(rows),
    supabase.from("business").select("one_person, accountant_approves").maybeSingle().then(rows),
  ]);
  if (!q) notFound();
  const p = payloadOf.parse(q.payload);
  const waiting = q.state === "waiting";
  const mine = q.asked_by === member.userId;
  const main = business.main_currency;
  const [lines, files, [month], asked, decided] = await Promise.all([
    linesOf(supabase, p),
    signedFiles(p.files ?? []),
    waiting ? loadMonths(supabase, monthStart(q.entry_date), q.entry_date) : [],
    momentText(q.asked_at, show),
    q.decided_at ? momentText(q.decided_at, show) : "",
  ]);
  const closed = isClosed(month);
  const agree = waiting && may && (!mine || (rule?.one_person ?? false));
  const amount = show.money(q.amount_minor, q.currency);
  const kind = W.kinds[q.kind as keyof typeof W.kinds];
  const facts: [string, React.ReactNode][] = [
    [W.what, kind],
    [W.day, show.longDay(q.entry_date)],
    [W.account, q.accounts.name],
    [W.to, q.counterparties?.name ?? lines.person ?? lines.into?.name],
    [
      lines.into ? words.money.arrived(lines.into.currency) : "",
      lines.into && p.to_amount ? show.money(p.to_amount, lines.into.currency) : null,
    ],
    [words.money.fee, p.fee ? show.money(p.fee, q.currency) : null],
    [words.buying.paid.how, p.method ? words.papers.methods[p.method as Method] : null],
    [words.kept.choose, lines.tax],
    [W.worth(main), q.currency === main ? null : show.money(q.base_minor, main)],
    [W.reference, p.reference],
    [W.note, q.memo ?? p.note],
    [W.why, p.reason],
    [W.askedOn, `${q.asked_name}, ${asked}`],
    [W.limitThen, show.money(q.limit_minor, main)],
  ];
  return (
    <>
      <PageHeader
        title={W.one}
        back={{ href: "/transactions/waiting", label: W.title }}
        sign={<ExpenseState state={q.state} />}
      />
      <div className="flex max-w-3xl flex-col gap-5">
        {done === "asked" && waiting ? <Alert tone="success">{W.asked}</Alert> : null}
        {q.state === "approved" ? (
          <Alert tone="success">
            {done === "agreed" ? W.agreed : `${W.answeredBy} ${q.decided_name}, ${decided}.`}
            {q.decided_alone ? ` ${W.alone}` : ""}{" "}
            <Link className={link} href={`/transactions/${id}`}>
              {W.openEntry}
            </Link>
          </Alert>
        ) : null}
        {q.state === "declined" || q.state === "withdrawn" ? (
          <p className="border-danger-edge rounded-lg border bg-danger-subtle px-4 py-3 text-danger">
            {q.answer ? <span className="block font-semibold break-words">{q.answer}</span> : null}
            {`${q.decided_name}, ${decided}`}
          </p>
        ) : null}
        <Card>
          <p className="border-b border-border px-4 py-4 font-display text-[34px] leading-tight font-bold tabular-nums sm:px-6 sm:py-5">
            {amount}
          </p>
          <dl className="grid gap-x-6 gap-y-3 px-4 py-4 sm:grid-cols-[13rem_1fr] sm:px-6 sm:py-5">
            {facts
              .filter(([, value]) => Boolean(value))
              .map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-muted max-sm:-mb-2.5 max-sm:text-sm">{label}</dt>
                  <dd className="min-w-0 break-words">{value}</dd>
                </div>
              ))}
          </dl>
          {lines.list.length > 0 ? (
            <div className="border-t border-border px-4 py-4 sm:px-6">
              <h2 className="mb-1 text-[15px] font-semibold">{W.forWhat}</h2>
              <ul className="max-h-96 divide-y divide-border overflow-y-auto">
                {lines.list.map((l) => (
                  <li key={l.key} className="flex items-center justify-between gap-4 py-1.5">
                    {l.href ? (
                      <Link className={link} href={l.href}>
                        {l.name}
                      </Link>
                    ) : (
                      <span className="py-1">{l.name}</span>
                    )}
                    <span className="tabular-nums">
                      {show.money(l.amount, l.currency ?? q.currency)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </Card>
        <PhotoList files={files} />
        {q.replaces_id ? (
          <p>
            <Link className={link} href={`/transactions/${q.replaces_id}`}>
              {W.corrects}
            </Link>
          </p>
        ) : null}
        {waiting ? (
          <Card className="p-4 sm:p-6">
            <p>
              {agree
                ? mine
                  ? W.ownAlone
                  : W.agreeAbout
                : mine
                  ? W.own
                  : rule?.accountant_approves
                    ? W.waitAccountant
                    : W.wait}
            </p>
            {agree && closed ? (
              <p className="mt-1 text-warning">{W.agreeToday(show.month(q.entry_date))}</p>
            ) : null}
            <div className="mt-4 flex flex-wrap items-start gap-2.5 empty:hidden">
              {agree ? (
                <OnePress
                  action={agreeToExpense}
                  fields={{ id, ...(closed ? { today: "yes" } : {}) }}
                  variant="accent"
                >
                  {W.agree}
                </OnePress>
              ) : null}
              {mine ? (
                <ConfirmAction
                  action={declineExpense}
                  fields={{ id, mine: "yes" }}
                  triggerLabel={W.takeBack}
                  triggerSize="md"
                  title={W.takeBackAsk}
                  description={W.takeBackAbout}
                  confirmLabel={W.takeBack}
                />
              ) : agree ? (
                <ConfirmAction
                  action={declineExpense}
                  fields={{ id }}
                  triggerLabel={W.decline}
                  triggerSize="md"
                  title={W.declineAsk}
                  description={W.declineAbout}
                  confirmLabel={W.decline}
                  reasonLabel={W.reason}
                />
              ) : null}
            </div>
          </Card>
        ) : null}
      </div>
    </>
  );
}

type Line = { key: string; name: string; amount: number; currency?: string; href?: string };

/** The names behind what was entered: categories, bills, the tax and the person. */
async function linesOf(db: FinanceDb, p: Payload) {
  const ids = [...new Set((p.parts ?? []).map((x) => x.account))].slice(0, 200);
  const billIds = (p.uses ?? []).map((u) => u.bill).slice(0, 500);
  const [accounts, bills, tax, employee, loan, into] = await Promise.all([
    ids.length ? db.from("chart_accounts").select("id, name").in("id", ids).then(rows) : [],
    billIds.length
      ? db.from("bills").select("id, number, currency").in("id", billIds).then(rows)
      : [],
    p.tax ? db.from("kept_taxes").select("name").eq("id", p.tax).maybeSingle().then(rows) : null,
    p.employee
      ? db
          .from("employees")
          .select("first_name, last_name")
          .eq("id", p.employee)
          .maybeSingle()
          .then(rows)
      : null,
    p.loan
      ? db.from("loans").select("name, currency").eq("id", p.loan).maybeSingle().then(rows)
      : null,
    p.to_account
      ? db.from("accounts").select("name, currency").eq("id", p.to_account).maybeSingle().then(rows)
      : null,
  ]);
  const list: Line[] = [
    ...(p.parts ?? []).map((x, i) => ({
      key: `part-${i}`,
      name: accounts.find((a) => a.id === x.account)?.name ?? "",
      amount: x.amount,
    })),
    ...(p.uses ?? []).map((u) => {
      const bill = bills.find((b) => b.id === u.bill);
      return {
        key: u.bill,
        name: billName(bill?.number ?? null),
        amount: u.amount,
        currency: bill?.currency,
        href: `/bills/${u.bill}`,
      };
    }),
    ...(loan && p.amount
      ? [
          {
            key: "loan",
            name: loan.name,
            amount: p.amount - (p.interest ?? 0),
            currency: loan.currency,
            href: `/loans/${p.loan}`,
          },
          {
            key: "interest",
            name: words.loans.interest,
            amount: p.interest ?? 0,
            currency: loan.currency,
          },
        ]
      : []),
  ];
  return {
    list,
    into,
    tax: tax?.name ?? null,
    person: employee ? `${employee.first_name} ${employee.last_name}` : null,
  };
}
