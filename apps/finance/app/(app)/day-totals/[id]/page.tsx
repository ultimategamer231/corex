import { WriteLink } from "@/components/reads";
import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Card } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getShow } from "@/lib/business";
import { type DayMessage, lookOf, stateOf } from "@/lib/days";
import { pageFrom, pageOf } from "@/lib/pages";
import { pageHref } from "@/lib/read-page";
import { READERS } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";
import { bookDay } from "../actions";

const W = words.days;
export const metadata: Metadata = { title: W.title };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ page?: string }> };

/** One day of another system, as it was sent. */
export default async function DayPage({ params, searchParams }: Props) {
  const { supabase } = await requireRoles(READERS);
  const [{ id }, query, show] = await Promise.all([params, searchParams, getShow()]);
  const page = pageFrom(query.page);
  const day = isUuid(id)
    ? await supabase
        .from("day_totals")
        .select(
          "id, day, revision, message, status, waits_for, entry_id, day_shops(id, name, currency)",
        )
        .eq("id", id)
        .maybeSingle()
        .then(rows)
    : null;
  if (!day) notFound();
  const { name, currency, id: shop } = day.day_shops;
  const message = day.message as unknown as DayMessage;
  const state = stateOf(day);
  const amount = (minor: number | null | undefined) => show.amount(Number(minor ?? 0), currency);
  const more = (
    [
      [W.rounding, message.rounding_minor],
      [W.difference, message.cash_difference_minor],
      [W.goods, message.cost_of_goods_minor],
    ] as const
  ).filter(([, minor]) => minor);
  const net = message.sales.reduce((s, l) => s + Number(l.net_minor), 0);
  const tax = message.sales.reduce((s, l) => s + Number(l.tax_minor ?? 0), 0);
  const received = message.received.reduce((s, l) => s + Number(l.amount_minor), 0);
  return (
    <>
      <PageHeader
        title={W.dayOf(name, show.day(day.day))}
        back={{ href: "/day-totals", label: W.title }}
        description={`${W.sent(day.revision)}, ${currency}`}
        sign={<State look={lookOf(state)}>{W.states[state]}</State>}
        actions={
          day.entry_id ? (
            <Link
              href={`/journal/${day.entry_id}`}
              className={buttonVariants({ variant: "secondary" })}
            >
              {W.entry}
            </Link>
          ) : null
        }
      />
      <div className="flex flex-col gap-5">
        {state === "accounts" ? (
          <Card className="items-start gap-3 p-4 sm:p-6">
            <p>{W.waitsAccounts}</p>
            <WriteLink
              href={`/day-totals/shops/${shop}`}
              className={buttonVariants({ variant: "accent" })}
            >
              {W.choose}
            </WriteLink>
          </Card>
        ) : null}
        {state === "month" || state === "rate" ? (
          <Card className="p-4 sm:p-6">
            <ActionForm action={bookDay} aria-label={W.bookNow}>
              <input type="hidden" name="id" value={day.id} />
              <input type="hidden" name="today" value={String(state === "month")} />
              <p>{state === "month" ? W.bookTodayAbout : W.waitsRate}</p>
              <div>
                <SubmitButton>{state === "month" ? W.bookToday : W.bookNow}</SubmitButton>
              </div>
            </ActionForm>
          </Card>
        ) : null}
        {state === "replaced" ? <p className="text-muted">{W.replacedAbout}</p> : null}
        <div className="grid items-start gap-5 xl:grid-cols-2">
          <TableScroll
            label={W.sold}
            foot={
              <Pages
                label={W.sold}
                page={page}
                total={message.sales.length}
                hrefFor={pageHref(`/day-totals/${day.id}`, {})}
              />
            }
          >
            <Table>
              <thead>
                <tr>
                  <Th>{W.sold}</Th>
                  <Th numeric>{W.net}</Th>
                  <Th numeric>{W.tax}</Th>
                </tr>
              </thead>
              <tbody>
                {pageOf(message.sales, page).map((l, i) => (
                  <tr key={i}>
                    <Td>{l.group}</Td>
                    <Td numeric>{amount(l.net_minor)}</Td>
                    <Td numeric>{l.tax_minor ? amount(l.tax_minor) : null}</Td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <Td>{W.total}</Td>
                  <Td numeric>{amount(net)}</Td>
                  <Td numeric>{amount(tax)}</Td>
                </tr>
              </tfoot>
            </Table>
          </TableScroll>
          <TableScroll label={W.received}>
            <Table>
              <thead>
                <tr>
                  <Th>{W.received}</Th>
                  <Th>{W.name}</Th>
                  <Th numeric>{W.amount}</Th>
                </tr>
              </thead>
              <tbody>
                {message.received.map((l, i) => (
                  <tr key={i}>
                    <Td>{W.ways[l.way]}</Td>
                    <Td>{l.name}</Td>
                    <Td numeric>{amount(l.amount_minor)}</Td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <Td colSpan={2}>{W.total}</Td>
                  <Td numeric>{amount(received)}</Td>
                </tr>
              </tfoot>
            </Table>
          </TableScroll>
        </div>
        {more.length > 0 ? (
          <Card className="max-w-2xl px-4 py-2 sm:px-6">
            <dl className="divide-y divide-border">
              {more.map(([label, minor]) => (
                <div key={label} className="flex justify-between gap-4 py-2.5">
                  <dt>{label}</dt>
                  <dd className="whitespace-nowrap">{amount(minor)}</dd>
                </div>
              ))}
            </dl>
          </Card>
        ) : null}
      </div>
    </>
  );
}
