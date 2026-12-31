import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type * as React from "react";
import { ConfirmAction } from "@/components/action-form";
import { Card } from "@/components/card";
import { PhotoList } from "@/components/money/photo-list";
import { PlaceCard } from "@/components/labels/place-card";
import { PageHeader } from "@/components/page-head";
import { WriteLink } from "@/components/reads";
import { State } from "@/components/state";
import { getBusiness, getShow } from "@/lib/business";
import { canSpread, spreadHref, spreadsOf } from "@/lib/costs";
import { signedFiles } from "@/lib/files";
import { loadEntry } from "@/lib/money-forms";
import { MANAGER, READERS, RECORDERS } from "@/lib/roles";
import { mayBuy } from "@/lib/buying";
import { maySell } from "@/lib/selling";
import { memberHas, requireRoles } from "@/lib/session";
import type { FinanceDb } from "@/lib/supabase";
import { words } from "@/words";
import { cancelBuying } from "../../bills/actions";
import { cancelSelling } from "../../invoices/actions";
import { cancelEntry } from "../actions";

const W = words.money;
export const metadata: Metadata = { title: W.entry };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string }> };
const DONE: Record<string, string> = {
  saved: W.saved,
  corrected: W.corrected,
  given: W.given,
  refunded: words.selling.done.refunded,
  back: words.buying.done.back,
};
const link = "inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline";

export default async function EntryPage({ params, searchParams }: Props) {
  const { supabase, member } = await requireRoles([...RECORDERS, "auditor"]);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [t, business, show, { done }] = await Promise.all([
    loadEntry(supabase, id),
    getBusiness(),
    getShow(),
    searchParams,
  ]);
  if (!t) {
    // Before the ledger a reversal was an entry of its own; an old link leads to its original.
    const old = await supabase
      .from("transactions")
      .select("reversal_of_id")
      .eq("id", id)
      .maybeSingle()
      .then(rows);
    if (old?.reversal_of_id) redirect(`/transactions/${old.reversal_of_id}`);
    notFound();
  }
  const manager = memberHas(member, MANAGER);
  const [files, booked, spreadable, spreads] = await Promise.all([
    signedFiles(t.money_files.map((f) => f.file_id)),
    manager
      ? supabase
          .from("journal_entries")
          .select("id")
          .eq("source_id", id)
          .order("entry_no")
          .limit(1)
          .then(rows)
      : [],
    manager && t.status !== "void" && t.for_kind === "direct" && canSpread(supabase, "money", id),
    manager ? spreadsOf(supabase, id) : [],
  ]);
  const payrollLink = manager ? await payrollLinkOf(supabase, id, t.for_kind) : null;
  const grantId = manager && t.for_kind === "grant_back" ? await grantOf(supabase, id) : null;
  const [loanId, sold] = manager ? await keptOf(supabase, id, t.for_kind) : [null, null];
  // Money of customers has pages of its own, where it is also cancelled.
  const refund = t.for_kind === "refund";
  const borrowed = t.for_kind === "loan" || t.for_kind === "loan_payment";
  const settles = ["sales_payment", "supplier_payment", "tax"].includes(t.for_kind) || borrowed;
  const main = business.main_currency;
  const cancelled = t.status === "void";
  const rate = String(Number(t.rate));
  const split = t.parts.length > 1;
  const taxIn = (p: (typeof t.parts)[number]) =>
    [
      W.taxOf(
        words.selling.taxOf(p.tax_name ?? "", show.figure(p.tax_percent ?? 0)),
        show.money(p.tax_minor, t.currency),
      ),
      p.cost_tax_minor > 0 ? W.taxNotBack(show.money(p.cost_tax_minor, t.currency)) : "",
    ]
      .filter(Boolean)
      .join(". ");
  const facts: [string, React.ReactNode][] = [
    [W.date, show.longDay(t.entry_date)],
    [
      t.kind === "transfer" ? W.moveFrom : t.kind === "in" ? W.paidInto : W.paidFrom,
      t.account?.name,
    ],
  ];
  if (t.kind === "transfer") {
    facts.push([W.moveTo, t.to_account?.name]);
    if (t.to_currency && t.to_currency !== t.currency)
      facts.push([W.arrived(t.to_currency), show.money(t.to_amount_minor, t.to_currency)]);
    if (t.fee_minor) facts.push([W.fee, show.money(t.fee_minor, t.currency)]);
  } else {
    if (!split)
      facts.push([
        W.forWhat,
        t.for_kind === "sales_payment"
          ? t.invoiceId
            ? W.invoicePaid
            : words.papers.deposit
          : t.for_kind === "supplier_payment"
            ? W.billPaid
            : t.for_kind === "supplier_refund"
              ? words.buying.refund.title
              : t.for_kind === "tax"
                ? W.taxOffice
                : t.parts[0]?.chart_accounts?.name,
      ]);
    facts.push([t.kind === "in" ? W.receivedFrom : W.paidTo, t.counterparties?.name]);
    if (!split && t.parts[0]?.tax_name) facts.push([W.tax, taxIn(t.parts[0])]);
    if (t.reference) facts.push([W.reference, t.reference]);
  }
  if (t.currency !== main)
    facts.push([
      W.inMain(main),
      W.atRate(
        show.money(t.base_minor, main),
        t.rate_divides ? W.rateText(rate, t.currency, main) : W.rateText(rate, main, t.currency),
      ),
    ]);
  if (t.memo) facts.push([W.note, t.memo]);

  return (
    <>
      <PageHeader
        title={W.kinds[t.kind]}
        back={{ href: "/transactions", label: W.title }}
        sign={
          cancelled ? (
            <State look="wrong">{W.cancelled}</State>
          ) : (
            <State look="done">{W.booked}</State>
          )
        }
        actions={
          manager && !cancelled && !settles ? (
            <>
              {t.for_kind === "direct" ? (
                <Link
                  href={`/transactions/${id}/correct`}
                  className={buttonVariants({ variant: "secondary" })}
                >
                  {W.correct}
                </Link>
              ) : null}
              {spreadable ? (
                <WriteLink
                  href={spreadHref("money", id)}
                  className={buttonVariants({ variant: "secondary" })}
                >
                  {words.costs.button}
                </WriteLink>
              ) : null}
              <ConfirmAction
                action={
                  refund
                    ? cancelSelling
                    : t.for_kind === "supplier_refund"
                      ? cancelBuying
                      : cancelEntry
                }
                fields={
                  refund || t.for_kind === "supplier_refund" ? { id, what: "refund" } : { id }
                }
                triggerLabel={W.cancel}
                title={W.cancelAsk}
                description={W.cancelAbout}
                confirmLabel={W.cancel}
                reasonLabel={W.reason}
              />
            </>
          ) : null
        }
      />
      <div className="flex max-w-3xl flex-col gap-5">
        {done && DONE[done] && !cancelled ? <Alert tone="success">{DONE[done]}</Alert> : null}
        {cancelled ? (
          <p className="border-danger-edge rounded-lg border bg-danger-subtle px-4 py-3 text-danger">
            {t.void_reason}
            {t.replacedBy ? (
              <>
                {". "}
                <Link className="font-semibold underline" href={`/transactions/${t.replacedBy}`}>
                  {W.seeNew}
                </Link>
              </>
            ) : null}
          </p>
        ) : null}
        <Card>
          <p className="border-b border-border px-4 py-4 font-display text-[34px] leading-tight font-bold tabular-nums sm:px-6 sm:py-5">
            {show.money(t.amount_minor, t.currency)}
          </p>
          <dl className="grid gap-x-6 gap-y-3 px-4 py-4 sm:grid-cols-[13rem_1fr] sm:px-6 sm:py-5">
            {facts.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-muted max-sm:-mb-2.5 max-sm:text-sm">{label}</dt>
                <dd className="min-w-0 break-words">{value ?? W.empty}</dd>
              </div>
            ))}
          </dl>
          {split ? (
            <div className="border-t border-border px-4 py-4 sm:px-6">
              <h2 className="mb-1 text-[15px] font-semibold">{W.forWhat}</h2>
              <ul className="divide-y divide-border">
                {t.parts.map((p) => (
                  <li key={p.line_no} className="flex justify-between gap-4 py-2.5">
                    <span>
                      {p.chart_accounts?.name}
                      {p.tax_name ? (
                        <span className="block text-sm text-muted">{taxIn(p)}</span>
                      ) : null}
                    </span>
                    <span className="tabular-nums">{show.money(p.amount_minor, t.currency)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </Card>
        {t.for_kind === "direct" && t.kind !== "transfer" ? (
          <PlaceCard
            db={supabase}
            kind="money"
            id={id}
            change={manager && !cancelled}
            reads={memberHas(member, READERS)}
          />
        ) : null}
        <PhotoList files={files} />
        {t.for_kind === "sales_payment" ? <p className="text-muted">{W.invoiceNote}</p> : null}
        {t.for_kind === "supplier_payment" ? <p className="text-muted">{W.billNote}</p> : null}
        {t.for_kind === "tax" ? <p className="text-muted">{W.taxNote}</p> : null}
        {t.for_kind === "payroll" ? <p className="text-muted">{W.payrollNote}</p> : null}
        {t.for_kind === "payroll_due" ? <p className="text-muted">{W.payrollDueNote}</p> : null}
        {t.for_kind === "kept_tax" ? <p className="text-muted">{W.keptNote}</p> : null}
        {t.for_kind === "staff_loan" ? <p className="text-muted">{W.loanNote}</p> : null}
        {t.for_kind === "loan" ? <p className="text-muted">{W.borrowedNote}</p> : null}
        {t.for_kind === "grant_back" ? <p className="text-muted">{W.grantBackNote}</p> : null}
        {t.for_kind === "loan_payment" ? <p className="text-muted">{W.loanPaid}</p> : null}
        <p className="flex flex-wrap gap-x-6">
          {spreads.map((s) => (
            <Link key={s.id} className={link} href={`/costs/${s.id}`}>
              {`${words.costs.title}: ${s.name}`}
            </Link>
          ))}
          {t.tax_payments && manager ? (
            <Link className={link} href={`/taxes/${t.tax_payments.return_id}`}>
              {W.openReturn}
            </Link>
          ) : null}
          {t.for_kind === "kept_tax" && manager ? (
            <Link className={link} href="/taxes/kept">
              {words.kept.title}
            </Link>
          ) : null}
          {payrollLink ? (
            <Link className={link} href={payrollLink.href}>
              {payrollLink.label}
            </Link>
          ) : null}
          {grantId ? (
            <Link className={link} href={`/grants/${grantId}`}>
              {W.openGrant}
            </Link>
          ) : null}
          {loanId ? (
            <Link className={link} href={`/loans/${loanId}`}>
              {W.openBorrowed}
            </Link>
          ) : null}
          {sold ? (
            <Link className={link} href={`/owned/${sold}`}>
              {W.openSold}
            </Link>
          ) : null}
          {t.for_kind === "sales_payment" && (await maySell()) ? (
            <Link className={link} href={`/invoices/payments/${id}`}>
              {W.openReceipt}
            </Link>
          ) : null}
          {t.for_kind === "supplier_payment" && (await mayBuy()) ? (
            <Link className={link} href={`/bills/payments/${id}`}>
              {W.openPayment}
            </Link>
          ) : null}
          {t.replaces_id ? (
            <Link className={link} href={`/transactions/${t.replaces_id}`}>
              {W.seeOld}
            </Link>
          ) : null}
          {booked[0] ? (
            <Link className={link} href={`/journal/${booked[0].id}`}>
              {W.openJournal}
            </Link>
          ) : null}
        </p>
      </div>
    </>
  );
}

/** The grant this money went back from. */
async function grantOf(db: FinanceDb, id: string) {
  const found = await db
    .from("money_entry_parts")
    .select("projects(grant_id)")
    .eq("entry_id", id)
    .limit(1)
    .then(rows);
  return found[0]?.projects?.grant_id ?? null;
}

/** The loan of the business this money belongs to, or the thing whose sale brought it. */
async function keptOf(
  db: FinanceDb,
  id: string,
  kind: string,
): Promise<[loan: string | null, sold: string | null]> {
  if (kind === "loan") return [id, null];
  if (kind === "loan_payment") {
    const paid = await db
      .from("loan_payments")
      .select("loan_id")
      .eq("id", id)
      .maybeSingle()
      .then(rows);
    return [paid?.loan_id ?? null, null];
  }
  if (kind !== "direct") return [null, null];
  const sold = await db.from("things").select("id").eq("money_id", id).limit(1).then(rows);
  return [null, sold[0]?.id ?? null];
}

/** The page of the debt or the advance this money belongs to. */
async function payrollLinkOf(db: FinanceDb, id: string, kind: string) {
  if (kind === "payroll_due") {
    const found = await db
      .from("payroll_due_payments")
      .select("due_id")
      .eq("entry_id", id)
      .order("due_id")
      .limit(1)
      .then(rows);
    return found[0] ? { href: `/payroll/due/${found[0].due_id}`, label: W.openDue } : null;
  }
  if (kind !== "staff_loan") return null;
  // Only for somebody who may see the pay of a single person.
  const [given, back] = await Promise.all([
    db.from("staff_loans").select("id").eq("id", id).limit(1).then(rows),
    db.from("staff_loan_steps").select("loan_id").eq("entry_id", id).limit(1).then(rows),
  ]);
  const loan = given[0]?.id ?? back[0]?.loan_id;
  return loan ? { href: `/payroll/advances/${loan}`, label: W.openLoan } : null;
}
