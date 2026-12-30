import { todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { lastTwelveMonths, periodFrom } from "@corex/product/period";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type * as React from "react";
import { Card } from "@/components/card";
import { Filters } from "@/components/filters";
import { PageHeader } from "@/components/page-head";
import { ReportView } from "@/components/report-view";
import { SendDialog } from "@/components/selling/send-dialog";
import { State } from "@/components/state";
import { getShow } from "@/lib/business";
import { contactStatements, loadContact, openFor } from "@/lib/contacts";
import { loadDocument } from "@/lib/documents";
import { demoInstance } from "@/lib/demo";
import { getSettings } from "@/lib/org";
import { pageFrom } from "@/lib/pages";
import { pageHref } from "@/lib/read-page";
import { MANAGER, RECORDERS } from "@/lib/roles";
import { loadCredits, maySell } from "@/lib/selling";
import { sendingFor } from "@/lib/send";
import { memberHas, requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.contacts;
const S = words.selling;
export const metadata: Metadata = { title: W.title };

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Partial<Record<"from" | "to" | "currency" | "page" | "done", string>>>;
};
const DONE: Record<string, string> = { added: W.added, saved: W.saved };

/** One customer or supplier: how to reach them, what is open, and the statement (FIN-29). */
export default async function ContactPage({ params, searchParams }: Props) {
  const { supabase, member } = await requireRoles(RECORDERS);
  const office = memberHas(member, MANAGER);
  const [{ id }, query, settings, show] = await Promise.all([
    params,
    searchParams,
    getSettings(),
    getShow(),
  ]);
  const contact = isUuid(id) ? await loadContact(supabase, id) : null;
  if (!contact) notFound();
  const customer = contact.type !== "vendor";
  const sells = customer && (await maySell());
  const period = periodFrom(query, lastTwelveMonths(todayIso(settings.timezone)));
  const [open, credits, statements] = await Promise.all([
    sells ? openFor(supabase, [id]) : new Map<string, never>(),
    sells ? loadCredits(supabase, id) : [],
    office && customer ? contactStatements(supabase, contact, "customer", period) : [],
  ]);
  const statement = sells ? await loadDocument(supabase, "statement", id, period) : null;
  const shown = statements.find((s) => s.currency === query.currency) ?? statements[0];
  const owes = [...(open.get(id) ?? [])].map(([currency, o]) => ({ currency, ...o }));
  const facts: [string, React.ReactNode][] = [
    [W.phone, contact.phone],
    [W.email, contact.email],
    [W.address, contact.address],
    [W.taxNumber, contact.tax_number],
    [W.note, contact.note],
  ];
  const choices = { ...period, currency: shown?.currency };
  return (
    <>
      <PageHeader
        title={contact.name}
        back={{ href: "/counterparties", label: W.title }}
        description={W.kinds[contact.type]}
        sign={contact.active ? null : <State look="quiet">{W.hidden}</State>}
        actions={
          <>
            {sells && contact.active ? (
              <>
                <Link
                  href={`/invoices/new?customer=${id}`}
                  className={buttonVariants({ variant: "accent" })}
                >
                  {W.newInvoice}
                </Link>
                <Link
                  href={`/invoices/pay?customer=${id}`}
                  className={buttonVariants({ variant: "secondary" })}
                >
                  {S.receive}
                </Link>
              </>
            ) : null}
            <Link
              href={`/transactions?contact=${id}`}
              className={buttonVariants({ variant: "secondary" })}
            >
              {W.seeMoney}
            </Link>
            {office ? (
              <Link
                href={`/counterparties/${id}/edit`}
                className={buttonVariants({ variant: "secondary" })}
              >
                {W.edit}
              </Link>
            ) : null}
          </>
        }
      />
      <div className="flex flex-col gap-5">
        {query.done && DONE[query.done] ? <Alert tone="success">{DONE[query.done]}</Alert> : null}
        <Card>
          {owes.length > 0 ? (
            <div className="flex flex-wrap gap-x-10 gap-y-3 border-b border-border px-4 py-4 sm:px-6">
              {owes.map(({ currency, minor, count }) => (
                <p key={currency}>
                  <span className="block text-sm text-muted">{W.owes}</span>
                  <span className="block font-display text-[26px] leading-tight font-bold tabular-nums">
                    {show.money(minor, currency)}
                  </span>
                  <span className="text-sm text-muted">{W.openInvoices(count)}</span>
                </p>
              ))}
            </div>
          ) : null}
          <dl className="grid gap-x-6 gap-y-3 px-4 py-4 sm:grid-cols-[10rem_1fr] sm:px-6">
            {facts
              .filter(([label, value]) => Boolean(value) || label === W.phone || label === W.email)
              .map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-muted max-sm:-mb-2.5 max-sm:text-sm">{label}</dt>
                  <dd className="min-w-0 break-words whitespace-pre-line">{value ?? W.empty}</dd>
                </div>
              ))}
          </dl>
        </Card>
        {credits.length > 0 ? (
          <Card className="px-4 py-4 sm:px-6">
            <h2 className="text-[15px] font-semibold">{S.creditCard}</h2>
            <p className="text-sm text-muted">{S.creditAbout}</p>
            <ul className="mt-2 divide-y divide-border">
              {credits.slice(0, 10).map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                  <p>
                    <span className="font-semibold tabular-nums">
                      {show.money(c.left, c.currency)}
                    </span>
                    <span className="block text-sm text-muted">
                      {S.creditLeft(show.day(c.since))}
                    </span>
                  </p>
                  {office ? (
                    <Link
                      href={`/invoices/refund/${c.id}`}
                      className={buttonVariants({ variant: "secondary", size: "sm" })}
                    >
                      {S.refund.button}
                    </Link>
                  ) : null}
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
        {statement ? (
          <div>
            <SendDialog
              {...await sendingFor(supabase, statement)}
              days={period}
              pdf={pageHref(`/invoices/file/statement/${id}/pdf`, period)(1)}
              label={S.sendStatement}
            />
          </div>
        ) : null}
        {office && customer ? (
          <div>
            <Filters label={W.period}>
              <div className="flex w-44 flex-col gap-1.5">
                <Label htmlFor="from">{W.from}</Label>
                <Input id="from" name="from" type="date" defaultValue={period.from} />
              </div>
              <div className="flex w-44 flex-col gap-1.5">
                <Label htmlFor="to">{W.to}</Label>
                <Input id="to" name="to" type="date" defaultValue={period.to} />
              </div>
              {statements.length > 1 ? (
                <div className="flex w-32 flex-col gap-1.5">
                  <Label htmlFor="currency">{W.currency}</Label>
                  <Select id="currency" name="currency" defaultValue={shown?.currency}>
                    {statements.map((s) => (
                      <option key={s.currency}>{s.currency}</option>
                    ))}
                  </Select>
                </div>
              ) : null}
            </Filters>
            {shown ? (
              <ReportView
                table={shown.table}
                exportHref={pageHref(`/counterparties/${id}/export`, choices)(1)}
                hrefFor={pageHref(`/counterparties/${id}`, choices)}
                demo={demoInstance() !== null}
                page={pageFrom(query.page)}
              />
            ) : (
              <Card className="p-6">
                <h2 className="font-display text-[19px] font-bold">{W.statement}</h2>
                <p className="mt-1 text-muted">{W.statementNone}</p>
              </Card>
            )}
          </div>
        ) : null}
      </div>
    </>
  );
}
