import { ConfirmAction } from "@corex/product/components/confirm-action";
import { date, money, personName } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { Alert } from "@corex/ui/components/alert";
import { Button, buttonVariants } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Initials } from "@corex/ui/components/initials";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, Pagination, pageFrom } from "@corex/ui/components/pagination";
import { TabLinks } from "@corex/ui/components/tab-links";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { cn } from "@corex/ui/lib/utils";
import { ArrowLeft, ArrowRight, Banknote, CircleCheck, Download, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { invoiceLabel } from "@/components/invoice-table";
import { StatusBadge } from "@/components/status-badge";
import { requireEdition } from "@/lib/edition";
import { getSettings } from "@/lib/org";
import {
  findPayments,
  methodLabel,
  onePayment,
  PAYMENT_TAB_LABEL,
  PAYMENT_TABS,
  paymentTab,
  receiptLabel,
} from "@/lib/payments";
import { searchWords } from "@/lib/people";
import { rows } from "@/lib/queries";
import { MONEY } from "@/lib/roles";
import { getRules } from "@/lib/rules";
import { memberHas, requireRoles } from "@/lib/session";
import type { SchoolDb } from "@/lib/supabase";
import { confirmPayment, rejectPayment } from "../fees/actions";

export const metadata: Metadata = { title: "Payments" };

type Params = { show?: string; q?: string; page?: string; id?: string; done?: string };
type Row = NonNullable<Awaited<ReturnType<typeof findPayments>>["data"]>[number];

const nameOf = (p: Row) =>
  p.first_name
    ? personName({
        first_name: p.first_name,
        middle_name: p.middle_name,
        last_name: p.last_name ?? "",
      })
    : "Unknown";
const amount = (p: Row) => money(p.amount_minor ?? 0, p.currency ?? "USD");

/**
 * Every payment of the school. Mobile money and bank transfers wait here until the
 * Finance Admin has checked them; the Admin and the Principal look.
 */
export default async function PaymentsPage({ searchParams }: { searchParams: Promise<Params> }) {
  requireEdition("highschool");
  const { supabase, member } = await requireRoles(MONEY);
  const [params, rules, { timezone }] = await Promise.all([
    searchParams,
    getRules(),
    getSettings(),
  ]);
  const editor = memberHas(member, rules.moneyEditors);
  const tab = paymentTab(params.show, rules.paymentsWait);
  const page = pageFrom(params.page);
  const [counts, list, done] = await Promise.all([
    supabase.rpc("payment_counts").then(rows),
    findPayments(supabase, tab, searchWords(params.q)).range(
      (page - 1) * PAGE_SIZE,
      page * PAGE_SIZE - 1,
    ),
    isUuid(params.done) ? onePayment(supabase, params.done).then(rows) : null,
  ]);
  if (list.error) throw new Error(list.error.message);
  const total = list.count ?? 0;
  const payments = list.data;
  const chosen =
    payments.find((p) => p.id === params.id) ??
    (isUuid(params.id) ? await onePayment(supabase, params.id).then(rows) : null);
  // What waits opens at once on a computer; phones start with the list.
  const open = chosen ?? (tab === "waiting" && editor ? payments[0] : undefined);
  const count = (status: string) =>
    counts.filter((c) => c.status === status).reduce((sum, c) => sum + c.payments, 0);
  const totals =
    tab === "all"
      ? []
      : counts.filter((c) => c.status === tab).sort((a, b) => b.currency.localeCompare(a.currency));

  const href = (change: Partial<Params>) => {
    const sp = new URLSearchParams();
    const next = { show: tab, q: params.q, page: params.page, ...change };
    for (const [key, value] of Object.entries(next)) if (value) sp.set(key, value);
    return `/payments?${sp.toString()}`;
  };

  return (
    <>
      <PageHeader
        title="Payments"
        description={
          rules.paymentsWait
            ? "Mobile money and bank transfers count only after a check. Cash counts at once."
            : "Every payment counts as soon as it is recorded."
        }
        actions={
          <>
            {/* A file, not a page: a plain link. */}
            <a
              href={href({ page: undefined }).replace("/payments?", "/payments/export?")}
              className={buttonVariants({ variant: "secondary" })}
            >
              <Download aria-hidden="true" />
              Export to Excel
            </a>
            {editor ? (
              <Link href="/payments/new" className={buttonVariants({ variant: "accent" })}>
                <Plus aria-hidden="true" />
                Record a payment
              </Link>
            ) : null}
          </>
        }
      />
      {done ? <Done payment={done} /> : null}
      <TabLinks
        label="Payments"
        className={cn("mb-5", chosen && "max-lg:hidden")}
        tabs={PAYMENT_TABS.filter(
          (t) => rules.paymentsWait || t === "all" || t === "confirmed" || count(t) > 0,
        ).map((t) => ({
          href: `/payments?show=${t}`,
          label:
            t === "waiting" && count(t) > 0
              ? `${PAYMENT_TAB_LABEL[t]} (${count(t)})`
              : PAYMENT_TAB_LABEL[t],
          active: t === tab,
        }))}
      />
      <div
        className={cn(
          "grid items-start gap-4 md:gap-5",
          open && "xl:grid-cols-[minmax(0,1fr)_23rem]",
          open && "lg:grid-cols-[minmax(0,1fr)_20rem]",
        )}
      >
        <div className={cn("flex min-w-0 flex-col gap-4", chosen && "max-lg:hidden")}>
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <form
              role="search"
              aria-label="Find payments"
              className="flex items-end gap-2 max-sm:w-full"
            >
              <input type="hidden" name="show" value={tab} />
              <div className="flex flex-1 flex-col gap-1.5">
                <Label htmlFor="q">Student or reference</Label>
                <Input id="q" name="q" type="search" defaultValue={params.q ?? ""} />
              </div>
              <Button type="submit" variant="secondary">
                Search
              </Button>
            </form>
            {totals.length > 0 ? (
              <p className="flex flex-wrap gap-x-4 text-[15px] text-ink-soft sm:py-2.5">
                In total
                {totals.map((t) => (
                  <strong key={t.currency} className="text-ink tabular-nums">
                    {money(t.amount_minor, t.currency)}
                  </strong>
                ))}
              </p>
            ) : null}
          </div>
          {payments.length === 0 ? (
            <EmptyState
              icon={tab === "waiting" && !params.q ? <CircleCheck /> : <Banknote />}
              title={
                params.q
                  ? "Nothing found"
                  : tab === "waiting"
                    ? "Nothing waits for a check"
                    : "No payments here"
              }
              description={
                params.q
                  ? "Try the student's name, their number or the reference."
                  : tab === "waiting"
                    ? "New mobile money and bank payments appear here."
                    : "Payments appear here once they are recorded."
              }
            />
          ) : (
            <PaymentTable
              payments={payments}
              openId={open?.id}
              hrefFor={(id) => href({ id })}
              status={tab === "all"}
              timezone={timezone}
            />
          )}
          <Pagination
            page={page}
            total={total}
            hrefFor={(p) => href({ page: String(p), id: undefined })}
          />
        </div>
        {open ? (
          <div className={cn("min-w-0 lg:sticky lg:top-20", !chosen && "max-lg:hidden")}>
            <Link
              href={href({ id: undefined })}
              className="mb-2 inline-flex min-h-11 items-center gap-2 font-semibold text-primary lg:hidden"
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              All payments
            </Link>
            <Details db={supabase} payment={open} editor={editor} timezone={timezone} />
          </div>
        ) : null}
      </div>
    </>
  );
}

/** What happened to the payment the member just worked on. */
function Done({ payment: p }: { payment: Row }) {
  const what = `${amount(p)} from ${nameOf(p)}`;
  return (
    <Alert tone={p.status === "rejected" ? "info" : "success"} className="mb-5">
      {p.status === "waiting"
        ? `${what} is saved. It counts once it is confirmed.`
        : p.status === "rejected"
          ? `${what} is rejected. The balance did not change.`
          : `${what} is confirmed. Receipt ${receiptLabel(p.receipt_number)} is ready.`}
      {p.receipt_id ? (
        <>
          {" "}
          <a className="font-semibold underline" href={`/fees/receipts/${p.receipt_id}/pdf`}>
            Open the receipt
          </a>
        </>
      ) : null}
    </Alert>
  );
}

function PaymentTable({
  payments,
  openId,
  hrefFor,
  status,
  timezone,
}: {
  payments: Row[];
  openId: string | null | undefined;
  hrefFor: (id: string) => string;
  /** Show each payment's state, on the tab with all of them. */
  status: boolean;
  timezone: string;
}) {
  return (
    <>
      <ul aria-label="Payments" className="flex flex-col gap-2.5 md:hidden">
        {payments.map((p) => (
          <li key={p.id}>
            <Link
              href={hrefFor(p.id ?? "")}
              className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-4 py-3"
            >
              <span className="min-w-0">
                <span className="block font-semibold">{nameOf(p)}</span>
                <span className="block text-sm text-muted">
                  {methodLabel(p.method)}, {date(p.received_at, timezone)}
                </span>
                {status ? (
                  <span className="mt-1 block">
                    <StatusBadge status={p.status ?? ""} />
                  </span>
                ) : null}
              </span>
              <span className="shrink-0 font-bold tabular-nums">{amount(p)}</span>
            </Link>
          </li>
        ))}
      </ul>
      <TableScroll label="Payments" className="hidden md:block">
        <Table>
          <thead>
            <tr>
              <Th>Student</Th>
              <Th>Paid by</Th>
              <Th>Received</Th>
              {status ? <Th>State</Th> : null}
              <Th className="text-right">Amount</Th>
            </tr>
          </thead>
          <tbody>
            {payments.map((p) => (
              <tr key={p.id} className={cn(p.id === openId && "bg-tint")}>
                <Td>
                  <Link
                    href={hrefFor(p.id ?? "")}
                    scroll={false}
                    aria-current={p.id === openId ? "true" : undefined}
                    className="group flex min-h-11 items-center gap-3"
                  >
                    <Initials name={nameOf(p)} className="max-xl:hidden" />
                    <span>
                      <span className="block font-semibold text-primary group-hover:underline">
                        {nameOf(p)}
                      </span>
                      <span className="block text-sm text-muted">{p.class}</span>
                    </span>
                  </Link>
                </Td>
                <Td>
                  {methodLabel(p.method)}
                  <span className="block text-sm text-muted">{p.reference}</span>
                </Td>
                <Td className="whitespace-nowrap">{date(p.received_at, timezone)}</Td>
                {status ? (
                  <Td>
                    <StatusBadge status={p.status ?? ""} />
                  </Td>
                ) : null}
                <Td className="text-right font-semibold whitespace-nowrap tabular-nums">
                  {amount(p)}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </TableScroll>
    </>
  );
}

/** One payment with everything needed to check it, and what confirming does. */
async function Details({
  db,
  payment: p,
  editor,
  timezone,
}: {
  db: SchoolDb;
  payment: Row;
  editor: boolean;
  timezone: string;
}) {
  const people = [p.entered_by, p.decided_by].filter((id): id is string => id !== null);
  const [balance, names] = await Promise.all([
    p.status === "waiting" && p.invoice_id
      ? db
          .from("invoice_balances")
          .select("total_minor, paid_minor")
          .eq("invoice_id", p.invoice_id)
          .maybeSingle()
          .then(rows)
      : null,
    people.length > 0 ? db.rpc("payment_people", { p_ids: people }).then(rows) : [],
  ]);
  const who = (id: string | null) =>
    names.find((n) => n.user_id === id)?.display_name ?? "Not known";
  const now = balance ? (balance.total_minor ?? 0) - (balance.paid_minor ?? 0) : null;
  const after = now === null ? null : now - (p.amount_minor ?? 0);
  const currency = p.currency ?? "USD";
  const facts: [string, React.ReactNode][] = [
    ["Paid by", methodLabel(p.method)],
    ...(p.reference ? [["Reference", p.reference] as [string, React.ReactNode]] : []),
    ["Received", date(p.received_at, timezone)],
    ["Entered by", who(p.entered_by)],
    ...(p.decided_by
      ? [
          [
            p.status === "rejected" ? "Rejected by" : "Checked by",
            `${who(p.decided_by)}, ${date(p.decided_at, timezone)}`,
          ] as [string, React.ReactNode],
        ]
      : []),
    ...(p.receipt_number !== null
      ? [["Receipt", receiptLabel(p.receipt_number)] as [string, React.ReactNode]]
      : []),
  ];
  const fields = { id: p.id ?? "", then: "list" };
  const label = `${amount(p)} from ${nameOf(p)}`;
  return (
    <section
      aria-labelledby="payment-title"
      className="flex flex-col gap-4 rounded-2xl border border-border bg-background p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="payment-title" className="font-display text-lg font-bold">
            {nameOf(p)}
          </h2>
          <p className="text-sm text-muted">
            {p.class ? `${p.class}, ` : ""}
            <Link
              href={`/fees/invoices/${p.invoice_id ?? ""}`}
              className="font-semibold text-primary underline-offset-4 hover:underline max-lg:inline-flex max-lg:min-h-11 max-lg:items-center"
            >
              {invoiceLabel(p.invoice_number)}
            </Link>
          </p>
        </div>
        <StatusBadge status={p.status ?? ""} />
      </div>
      <p className="font-display text-3xl font-extrabold tabular-nums">{amount(p)}</p>
      <dl className="flex flex-col gap-2 text-[15px]">
        {facts.map(([term, value]) => (
          <div key={term} className="flex justify-between gap-4">
            <dt className="shrink-0 text-ink-soft">{term}</dt>
            <dd className="min-w-0 text-right font-semibold break-words">{value}</dd>
          </div>
        ))}
      </dl>
      {p.reason ? (
        <p className="rounded-xl bg-danger-subtle px-4 py-3 text-[15px] text-danger">{p.reason}</p>
      ) : null}
      {p.status === "waiting" ? (
        <>
          <p className="flex gap-2 text-[15px] text-ink-soft">
            <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
            This reference has not been used before.
          </p>
          {now !== null && after !== null ? (
            <dl className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-xl bg-surface px-4 py-3">
              <div>
                <dt className="text-sm text-ink-soft">Balance now</dt>
                <dd className="font-display text-lg font-bold tabular-nums">
                  {money(now, currency)}
                </dd>
              </div>
              <ArrowRight aria-hidden="true" className="size-5 text-primary" />
              <div>
                <dt className="text-sm text-ink-soft">
                  {editor ? "After you confirm" : "Once confirmed"}
                </dt>
                <dd className="font-display text-lg font-bold tabular-nums">
                  {money(Math.max(0, after), currency)}
                </dd>
              </div>
            </dl>
          ) : null}
          {editor ? (
            <div className="flex flex-col gap-2 [&>button]:w-full">
              <ConfirmAction
                action={confirmPayment}
                fields={fields}
                triggerLabel="Confirm and issue receipt"
                triggerVariant="accent"
                triggerSize="md"
                title={`Confirm ${label}?`}
                description="Check first that the money arrived. The balance goes down and a receipt is issued."
                confirmLabel="Confirm payment"
                variant="primary"
              />
              <ConfirmAction
                action={rejectPayment}
                fields={fields}
                triggerLabel="Reject with a reason"
                triggerSize="md"
                title={`Reject ${label}?`}
                description="The balance stays as it is. The family can read your reason."
                confirmLabel="Reject payment"
                reasonLabel="Reason"
              />
            </div>
          ) : (
            <p className="text-[15px] text-muted">The Finance Admin confirms or rejects it.</p>
          )}
        </>
      ) : null}
      {p.receipt_id ? (
        <a
          href={`/fees/receipts/${p.receipt_id}/pdf`}
          className={buttonVariants({ variant: "secondary" })}
        >
          <Download aria-hidden="true" />
          Receipt (PDF)
        </a>
      ) : null}
    </section>
  );
}
