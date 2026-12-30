import { todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type * as React from "react";
import { ConfirmAction } from "@/components/action-form";
import { Card } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { SideCard } from "@/components/selling/side";
import { State } from "@/components/state";
import { TaxEntries } from "@/components/taxes/entries";
import { TaxFigures } from "@/components/taxes/figures";
import { FileReturn } from "@/components/taxes/file-form";
import { PayReturn } from "@/components/taxes/pay-form";
import { getBusiness, getShow } from "@/lib/business";
import { loadPlaces, typed } from "@/lib/money-forms";
import { getSettings } from "@/lib/org";
import { pageFrom } from "@/lib/pages";
import { pageHref } from "@/lib/read-page";
import { READERS } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { keptFigures, loadOpenFigures, loadTaxSetup, periodName, returnState } from "@/lib/taxes";
import { words } from "@/words";
import { cancelPayment, takeBackReturn } from "../actions";

const W = words.taxes;
export const metadata: Metadata = { title: W.returnOf };

const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline underline-offset-[3px] hover:decoration-2";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ entries?: string }> };

/** One return with the figures it was made with (FIN-26). */
export default async function ReturnPage({ params, searchParams }: Props) {
  const { supabase } = await requireRoles(READERS);
  const [{ id }, query, show, business, settings] = await Promise.all([
    params,
    searchParams,
    getShow(),
    getBusiness(),
    getSettings(),
  ]);
  if (!isUuid(id)) notFound();
  const [r, payments, corrections, changed, setup, places, booked] = await Promise.all([
    supabase.from("tax_returns").select("*").eq("id", id).maybeSingle().then(rows),
    supabase
      .from("tax_payments")
      .select("id, settled_minor, money_entries(entry_date, amount_minor, currency)")
      .eq("return_id", id)
      .eq("status", "posted")
      .order("created_at")
      .limit(200)
      .then(rows),
    supabase
      .from("tax_returns")
      .select("id, filed_on, status")
      .eq("corrects_id", id)
      .eq("status", "filed")
      .order("created_at")
      .limit(100)
      .then(rows),
    supabase.from("tax_changes").select("entries, tax_minor").eq("id", id).maybeSingle().then(rows),
    loadTaxSetup(supabase),
    loadPlaces(supabase, false),
    supabase
      .from("journal_entries")
      .select("id")
      .eq("source_kind", "tax_return")
      .eq("source_id", id)
      .order("entry_no")
      .limit(1)
      .then(rows),
  ]);
  if (!r) notFound();
  const main = business.main_currency;
  const today = todayIso(settings.timezone);
  const money = (minor: number) => show.money(minor, r.currency);
  const period = periodName(r.from_date, r.to_date, show);
  const state = returnState(r);
  const back = r.left_minor > 0;
  const cancelled = r.status === "void";
  const carried = r.left_over === "carry";
  const open = carried ? 0 : r.due_minor + r.left_minor - r.settled_minor;
  const rate = String(Number(r.rate));
  const facts: [string, React.ReactNode][] = [
    [W.handedIn, show.day(r.filed_on)],
    [W.reference, r.reference],
    [
      W.rate,
      r.currency === main
        ? null
        : [
            r.rate_divides
              ? words.money.rateText(rate, r.currency, main)
              : words.money.rateText(rate, main, r.currency),
            r.rate_source,
          ]
            .filter(Boolean)
            .join(", "),
    ],
  ];
  return (
    <>
      <PageHeader
        title={r.kind === "correction" ? W.correctionOf(period) : W.titleOf(period)}
        back={{ href: "/taxes", label: W.title }}
        sign={<State look={state.look}>{state.label}</State>}
        actions={
          open > 0 && !cancelled ? (
            <PayReturn
              id={crypto.randomUUID()}
              returnId={id}
              back={back}
              open={typed(open, r.currency, business.country)}
              currency={r.currency}
              places={places}
              main={main}
              today={today}
            />
          ) : null
        }
      />
      {cancelled ? (
        <p className="border-danger-edge mb-5 rounded-lg border bg-danger-subtle px-4 py-3 text-danger">
          {r.void_reason}
        </p>
      ) : null}
      {changed && setup ? (
        <section
          aria-labelledby="changed"
          className="border-wait-edge mb-5 rounded-xl border bg-warning-subtle p-4 sm:px-6"
        >
          <h2 id="changed" className="font-display text-[19px] font-bold">
            {W.changes}
          </h2>
          <p className="mt-0.5 max-w-[720px]">{W.changesAbout}</p>
          <p className="mt-1 mb-3 font-semibold tabular-nums">
            {W.changeOf(show.count(changed.entries ?? 0), show.money(changed.tax_minor ?? 0, main))}
          </p>
          <FileReturn
            period={period}
            to={r.to_date}
            figures={await loadOpenFigures(supabase, r.to_date, r.from_date)}
            setup={setup}
            main={main}
            today={today}
            corrects={id}
          />
        </section>
      ) : null}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-7">
          <Card className="overflow-hidden">
            <dl className="grid gap-x-6 gap-y-3 border-b border-border px-4 py-4 sm:grid-cols-[13rem_1fr] sm:px-6 sm:py-5">
              {facts
                .filter(([, value]) => Boolean(value))
                .map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="text-muted max-sm:-mb-2.5 max-sm:text-sm">{label}</dt>
                    <dd className="min-w-0 break-words">{value}</dd>
                  </div>
                ))}
            </dl>
            <TaxFigures
              figures={keptFigures(r.figures)}
              currency={r.currency}
              brought={r.brought_minor}
            />
          </Card>
          {cancelled ? null : (
            <TaxEntries
              db={supabase}
              of={{ returnId: id }}
              page={pageFrom(query.entries)}
              hrefFor={pageHref(`/taxes/${id}`, {}, { name: "entries" })}
            />
          )}
        </div>
        <div className="flex flex-col gap-4">
          {cancelled ? null : (
            <SideCard title={W.money}>
              {open > 0 ? (
                <>
                  <p className="text-sm text-muted">{back ? W.stillComing : W.stillOpen}</p>
                  <p className="font-display text-[26px] leading-tight font-bold tabular-nums">
                    {money(open)}
                  </p>
                </>
              ) : (
                <p className="text-ink-soft">
                  {!carried ? W.nothingOpen : r.used_in ? W.isUsed : W.isCarried}
                </p>
              )}
              {r.used_in ? (
                <Link className={link} href={`/taxes/${r.used_in}`}>
                  {W.seeLater}
                </Link>
              ) : null}
              {payments.length > 0 ? (
                <ul className="mt-3 divide-y divide-border border-t border-border">
                  {payments.map((p) => {
                    const day = show.shortDay(p.money_entries.entry_date);
                    return (
                      <li key={p.id} className="py-2.5">
                        <p className="flex justify-between gap-3">
                          <Link className={link} href={`/transactions/${p.id}`}>
                            {back ? W.cameOn(day) : W.paidOn(day)}
                          </Link>
                          <span className="self-center font-semibold tabular-nums">
                            {show.money(p.money_entries.amount_minor, p.money_entries.currency)}
                          </span>
                        </p>
                        <ConfirmAction
                          action={cancelPayment}
                          fields={{ id: p.id }}
                          triggerLabel={W.cancelPayment}
                          title={W.cancelPaymentAsk}
                          description={W.cancelPaymentAbout}
                          confirmLabel={W.cancelPayment}
                          reasonLabel={W.reason}
                        />
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </SideCard>
          )}
          {corrections.length > 0 ? (
            <SideCard title={W.corrections}>
              <ul>
                {corrections.map((c) => (
                  <li key={c.id}>
                    <Link className={link} href={`/taxes/${c.id}`}>
                      {show.day(c.filed_on)}
                    </Link>
                  </li>
                ))}
              </ul>
            </SideCard>
          ) : null}
          <SideCard title={words.menu.more}>
            <div className="flex flex-col items-start gap-1.5">
              {r.corrects_id ? (
                <Link className={link} href={`/taxes/${r.corrects_id}`}>
                  {W.seeCorrected}
                </Link>
              ) : null}
              {booked[0] ? (
                <Link className={link} href={`/journal/${booked[0].id}`}>
                  {W.openJournal}
                </Link>
              ) : null}
              {cancelled ? null : (
                <ConfirmAction
                  action={takeBackReturn}
                  fields={{ id }}
                  triggerLabel={W.takeBack}
                  title={W.takeBackAsk}
                  description={W.takeBackAbout}
                  confirmLabel={W.takeBack}
                  reasonLabel={W.reason}
                />
              )}
            </div>
          </SideCard>
        </div>
      </div>
    </>
  );
}
