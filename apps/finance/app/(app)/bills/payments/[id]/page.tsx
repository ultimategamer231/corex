import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type * as React from "react";
import { ConfirmAction } from "@/components/action-form";
import { Card } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { SideCard } from "@/components/selling/side";
import { State } from "@/components/state";
import { getShow } from "@/lib/business";
import { billName, requireBillsReader } from "@/lib/buying";
import type { Method } from "@/lib/document";
import { groupHref } from "@/lib/kept";
import { MANAGER, READERS } from "@/lib/roles";
import { memberHas } from "@/lib/session";
import { words } from "@/words";
import { cancelBuying } from "../../actions";

const W = words.buying;
const P = W.paid;
export const metadata: Metadata = { title: W.paying.title };
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ done?: string }>;
};
const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline underline-offset-[3px]";

/** One payment to a supplier: from where, how, and what it paid. */
export default async function SupplierPaymentPage({ params, searchParams }: Props) {
  const { supabase, member } = await requireBillsReader();
  const [{ id }, { done }, show] = await Promise.all([params, searchParams, getShow()]);
  if (!isUuid(id)) notFound();
  const [payment, entry, bills, ahead, kept] = await Promise.all([
    supabase
      .from("supplier_payments")
      .select("number, method, status, void_reason, contact_id, counterparties(name)")
      .eq("id", id)
      .maybeSingle()
      .then(rows),
    supabase
      .from("money_entries")
      .select(
        "entry_date, amount_minor, currency, reference, account:accounts!money_entries_account_id_fkey(name)",
      )
      .eq("id", id)
      .maybeSingle()
      .then(rows),
    supabase
      .from("bill_allocations")
      .select("id, amount_minor, bills(id, number, currency)")
      .eq("payment_id", id)
      .order("created_at")
      .limit(500)
      .then(rows),
    supabase
      .from("supplier_credits")
      .select("amount_minor, currency")
      .eq("id", id)
      .maybeSingle()
      .then(rows),
    supabase
      .from("supplier_taxes")
      .select("id, name, amount_minor, currency, tax_id, kept_on")
      .eq("payment_id", id)
      .eq("status", "posted")
      .order("created_at")
      .limit(500)
      .then(rows),
  ]);
  if (!payment || !entry) notFound();
  const cancelled = payment.status === "void";
  const office = memberHas(member, MANAGER);
  const books = memberHas(member, READERS);
  const [tax] = kept;
  const facts: [string, React.ReactNode][] = [
    [
      P.to,
      <Link key="to" className={link} href={`/counterparties/${payment.contact_id}`}>
        {payment.counterparties?.name}
      </Link>,
    ],
    [P.day, show.day(entry.entry_date)],
    [P.from, entry.account?.name],
    [P.how, words.papers.methods[payment.method as Method]],
    [P.reference, entry.reference],
  ];
  return (
    <>
      <PageHeader
        title={P.title(String(payment.number))}
        back={{ href: "/bills", label: W.backTo }}
        sign={
          cancelled ? (
            <State look="quiet">{W.state.void}</State>
          ) : (
            <State look="done">{W.state.paid}</State>
          )
        }
      />
      {(done === "paid" || done === "ahead") && !cancelled ? (
        <Alert tone="success" className="mb-5">
          {W.done[done]}
        </Alert>
      ) : null}
      {cancelled ? (
        <p className="border-danger-edge mb-5 rounded-lg border bg-danger-subtle px-4 py-3 text-danger">
          {payment.void_reason}
        </p>
      ) : null}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,44rem)_20rem]">
        <Card>
          <p className="border-b border-border px-4 py-4 font-display text-[34px] leading-tight font-bold tabular-nums sm:px-6 sm:py-5">
            {show.money(entry.amount_minor, entry.currency)}
          </p>
          <dl className="grid gap-x-6 gap-y-3 px-4 py-4 sm:grid-cols-[13rem_1fr] sm:items-center sm:px-6 sm:py-5">
            {facts
              .filter(([, value]) => Boolean(value))
              .map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-muted max-sm:-mb-2.5 max-sm:text-sm">{label}</dt>
                  <dd className="min-w-0 break-words">{value}</dd>
                </div>
              ))}
          </dl>
        </Card>
        <div className="flex flex-col gap-4">
          {bills.length > 0 || ahead ? (
            <SideCard title={P.for}>
              <ul className="max-h-96 divide-y divide-border overflow-y-auto">
                {bills.map((a) =>
                  a.bills ? (
                    <li key={a.id} className="flex items-center justify-between gap-3">
                      <Link className={link} href={`/bills/${a.bills.id}`}>
                        {billName(a.bills.number)}
                      </Link>
                      <span className="tabular-nums">
                        {show.money(a.amount_minor, a.bills.currency)}
                      </span>
                    </li>
                  ) : null,
                )}
              </ul>
              {ahead ? (
                <p className="mt-2">{P.ahead(show.money(ahead.amount_minor, ahead.currency))}</p>
              ) : null}
            </SideCard>
          ) : null}
          {tax ? (
            <SideCard title={words.kept.title}>
              <p className="flex justify-between gap-3">
                <span>{tax.name}</span>
                <span className="font-semibold tabular-nums">
                  {show.money(
                    kept.reduce((sum, k) => sum + k.amount_minor, 0),
                    tax.currency,
                  )}
                </span>
              </p>
              <p className="mt-2 flex flex-wrap gap-x-5">
                <a className={link} href={`/bills/payments/${id}/kept/pdf`}>
                  {words.kept.statementOpen}
                </a>
                {books ? (
                  <Link
                    className={link}
                    href={groupHref({
                      tax: tax.tax_id,
                      month: tax.kept_on,
                      currency: tax.currency,
                    })}
                  >
                    {words.kept.see}
                  </Link>
                ) : null}
              </p>
            </SideCard>
          ) : null}
          {office ? (
            <SideCard title={words.menu.more}>
              <Link className={link} href={`/transactions/${id}`}>
                {P.openEntry}
              </Link>
              {cancelled ? null : (
                <div className="mt-2">
                  <ConfirmAction
                    action={cancelBuying}
                    fields={{ id, what: "payment" }}
                    triggerLabel={P.cancel}
                    title={P.cancelAsk}
                    description={P.cancelAbout}
                    confirmLabel={P.cancel}
                    reasonLabel={W.reason}
                  />
                </div>
              )}
            </SideCard>
          ) : null}
        </div>
      </div>
    </>
  );
}
