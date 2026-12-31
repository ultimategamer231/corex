import { isUuid } from "@corex/product/ids";
import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type * as React from "react";
import { Card, CardHead } from "@/components/card";
import { HandOver } from "@/components/kept/hand-over";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { SideCard } from "@/components/selling/side";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getShow } from "@/lib/business";
import { groupFrom, groupHref, keptState, loadKeptLines, requireKept } from "@/lib/kept";
import { loadFormBasics, loadPlaces } from "@/lib/money-forms";
import { pageFrom, pageOf } from "@/lib/pages";
import { pageHref } from "@/lib/read-page";
import { words } from "@/words";

const W = words.kept;
export const metadata: Metadata = { title: W.title };
type Props = {
  params: Promise<{ tax: string }>;
  searchParams: Promise<{ month?: string; currency?: string; page?: string }>;
};
const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline underline-offset-[3px] hover:decoration-2";

/** One list for the tax office: from whom, on what, and how much; and handing it over (FIN-99). */
export default async function KeptGroupPage({ params, searchParams }: Props) {
  const { supabase, office } = await requireKept();
  const [{ tax }, query] = await Promise.all([params, searchParams]);
  const group = isUuid(tax) ? groupFrom(tax, query) : null;
  const lines = group ? await loadKeptLines(supabase, group) : [];
  const [first] = lines;
  if (!group || !first) notFound();
  const [show, basics, places] = await Promise.all([
    getShow(),
    loadFormBasics(),
    office ? loadPlaces(supabase, false) : [],
  ]);
  const { currency } = group;
  const month = show.month(group.month);
  const open = lines.filter((l) => l.paid_id === null);
  const sum = (list: typeof lines) => list.reduce((s, l) => s + l.amount_minor, 0);
  const due = open.flatMap((l) => l.due_on ?? []).sort()[0] ?? null;
  const state = keptState({ open: sum(open), due }, basics.today);
  const missing = new Set(lines.filter((l) => !l.number).map((l) => l.contact_id)).size;
  const page = pageFrom(query.page);
  const paid = new Map<string, { day: string; amount: number }>();
  for (const l of lines)
    if (l.paid_id)
      paid.set(l.paid_id, {
        day: l.money_entries?.entry_date ?? "",
        amount: (paid.get(l.paid_id)?.amount ?? 0) + l.amount_minor,
      });
  const title = W.list(first.name, month);
  const facts: [string, React.ReactNode][] = [
    [W.office, first.authority],
    [W.due, due ? show.day(due) : null],
    [W.whole, show.money(sum(lines), currency)],
    [W.handed, paid.size > 0 ? show.money(sum(lines) - sum(open), currency) : null],
  ];
  return (
    <>
      <PageHeader
        title={title}
        back={{ href: "/taxes/kept", label: W.title }}
        sign={<State look={state.look}>{state.text}</State>}
        actions={
          <>
            <a
              href={groupHref(group, "/export")}
              className={buttonVariants({ variant: "secondary" })}
            >
              {W.excel}
            </a>
            {office && open.length > 0 && places.length > 0 ? (
              <HandOver
                id={crypto.randomUUID()}
                lines={open.map((l) => l.id)}
                title={title}
                sum={show.money(sum(open), currency)}
                currency={currency}
                places={places}
                main={basics.main}
                today={basics.today}
              />
            ) : null}
          </>
        }
      />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-3">
          <TableScroll
            label={title}
            head={<CardHead id="list" title={W.suppliers} />}
            foot={
              <Pages
                label={W.suppliers}
                page={page}
                total={lines.length}
                hrefFor={pageHref(`/taxes/kept/${tax}`, {
                  month: query.month,
                  currency: query.currency,
                })}
              />
            }
          >
            <Table>
              <thead>
                <tr>
                  <Th>{W.supplier}</Th>
                  <Th className="@max-xl:hidden">{W.taxNumber}</Th>
                  <Th className="@max-2xl:hidden">{W.day}</Th>
                  <Th numeric className="@max-xl:hidden">
                    {W.counted}
                  </Th>
                  <Th numeric className="@max-2xl:hidden">
                    {W.percent}
                  </Th>
                  <Th numeric>{W.kept}</Th>
                </tr>
              </thead>
              <tbody>
                {pageOf(lines, page).map((l) => {
                  const number = l.number ?? <span className="text-danger">{W.noNumber}</span>;
                  return (
                    <tr key={l.id} className="align-top">
                      <Td className="py-1">
                        <Link
                          className={link}
                          href={`/counterparties/${l.contact_id}?side=supplier`}
                        >
                          {l.supplier}
                        </Link>
                        <span className="-mt-1 block pb-1.5 text-sm text-muted">
                          <Link
                            href={`/bills/payments/${l.payment_id}`}
                            className="inline-flex min-h-11 items-center underline-offset-[3px] hover:underline"
                          >
                            {l.bill}
                          </Link>
                          <span className="block @xl:hidden">
                            {W.taxNumber}: {number}
                          </span>
                        </span>
                      </Td>
                      <Td className="pt-4 @max-xl:hidden">{number}</Td>
                      <Td className="pt-4 whitespace-nowrap @max-2xl:hidden">
                        {show.shortDay(l.kept_on)}
                      </Td>
                      <Td numeric className="pt-4 @max-xl:hidden">
                        {show.amount(l.on_minor, currency)}
                      </Td>
                      <Td numeric className="pt-4 @max-2xl:hidden">
                        {`${show.figure(l.percent)}%`}
                      </Td>
                      <Td numeric className="pt-4 font-semibold">
                        {show.amount(l.amount_minor, currency)}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <Td>{W.total}</Td>
                  <Td className="@max-xl:hidden" />
                  <Td className="@max-2xl:hidden" />
                  <Td numeric className="@max-xl:hidden">
                    {show.amount(
                      lines.reduce((s, l) => s + l.on_minor, 0),
                      currency,
                    )}
                  </Td>
                  <Td className="@max-2xl:hidden" />
                  <Td numeric>{show.money(sum(lines), currency)}</Td>
                </tr>
              </tfoot>
            </Table>
          </TableScroll>
          {missing > 0 ? <p className="text-[15px] text-muted">{W.missing(missing)}</p> : null}
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <Card>
            <p className="border-b border-border px-4 py-4 sm:px-5">
              <span className="block text-sm text-muted">{W.stillOpen}</span>
              <span className="font-display text-[28px] leading-tight font-bold tabular-nums">
                {show.money(sum(open), currency)}
              </span>
            </p>
            <dl className="grid gap-y-2.5 px-4 py-4 sm:px-5">
              {facts.map(([label, value]) =>
                value ? (
                  <div key={label} className="flex justify-between gap-4">
                    <dt className="text-muted">{label}</dt>
                    <dd className="text-right tabular-nums">{value}</dd>
                  </div>
                ) : null,
              )}
            </dl>
          </Card>
          <SideCard title={W.payments}>
            {paid.size === 0 ? (
              <p className="text-muted">{W.noPayments}</p>
            ) : (
              <ul className="-my-1 divide-y divide-border">
                {[...paid].map(([entry, p]) => (
                  <li key={entry} className="flex items-center justify-between gap-4 py-1">
                    <Link href={`/transactions/${entry}`} className={link}>
                      {show.day(p.day)}
                    </Link>
                    <span className="tabular-nums">{show.money(p.amount, currency)}</span>
                  </li>
                ))}
              </ul>
            )}
          </SideCard>
        </div>
      </div>
    </>
  );
}
