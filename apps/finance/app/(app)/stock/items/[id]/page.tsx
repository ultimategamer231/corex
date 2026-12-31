import { todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CARD, CardHead } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PartNote } from "@/components/part-note";
import { WriteLink } from "@/components/reads";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getBusiness, getShow } from "@/lib/business";
import { documentOf } from "@/lib/journal-entry";
import { getSettings } from "@/lib/org";
import { pageFrom } from "@/lib/pages";
import { pageHref, readPage } from "@/lib/read-page";
import { loadItems } from "@/lib/selling";
import { amountOf, averageOf, goodsState, loadGoods } from "@/lib/stock";
import { requireStockPage } from "@/lib/stock-access";
import { words } from "@/words";

const W = words.stock;
const I = W.itemPage;
export const metadata: Metadata = { title: W.item };
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string; done?: string }>;
};

/** One item: how many there are, and everything that happened to it, the newest first. */
export default async function StockItemPage({ params, searchParams }: Props) {
  const { supabase, state, keeps, office, costs } = await requireStockPage();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const [show, business, settings, items] = await Promise.all([
    getShow(),
    getBusiness(),
    getSettings(),
    loadItems(supabase),
  ]);
  const item = items.find((i) => i.id === id && i.tracked);
  if (!item) notFound();
  const main = business.main_currency;
  const [goods, moves] = await Promise.all([
    loadGoods(supabase, todayIso(settings.timezone), costs).then((all) =>
      all.find((g) => g.id === id),
    ),
    readPage(pageFrom(query.page), (from, to) =>
      supabase
        .rpc("item_moves", { p_item_id: id }, { count: "exact" })
        .order("place")
        .range(from, to),
    ),
  ]);
  const now = goods ?? {
    quantity: 0,
    value: costs ? 0 : null,
    low: null,
    active: item.active,
    coming: 0,
  };
  const sign = goodsState(now);
  const average = averageOf(now);
  const facts: [label: string, value: string][] = [
    [W.quantity, amountOf(show, now.quantity, item.unit)],
    ...(now.coming > 0 ? [[W.coming, show.figure(now.coming)] as [string, string]] : []),
    ...(now.low === null ? [] : [[I.lowAt, show.figure(now.low)] as [string, string]]),
    ...(average === null ? [] : [[W.cost, show.money(average, main)] as [string, string]]),
    ...(costs ? [[W.value, show.money(now.value, main)] as [string, string]] : []),
    [I.price, show.money(item.price_minor, item.currency)],
  ];
  return (
    <>
      <PageHeader
        title={item.name}
        back={{ href: "/stock", label: W.title }}
        sign={sign ? <State look={sign.look}>{sign.label}</State> : null}
        description={item.code}
        actions={
          <>
            {keeps ? (
              <WriteLink
                href={`/stock/changes/new?item=${id}`}
                className={buttonVariants({ variant: "secondary" })}
              >
                {W.changes.add}
              </WriteLink>
            ) : null}
            {office ? (
              <WriteLink
                href={`/invoices/items/${id}`}
                className={buttonVariants({ variant: "secondary" })}
              >
                {I.edit}
              </WriteLink>
            ) : null}
          </>
        }
      />
      {state === "read" ? <PartNote part="stock" /> : null}
      {query.done === "item" ? (
        <Alert tone="success" className="mb-5">
          {words.selling.items.saved}
        </Alert>
      ) : null}
      <dl className={`${CARD} mb-5 flex flex-wrap gap-x-10 gap-y-4 p-4 sm:p-6`}>
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="font-display text-[20px] font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {moves.total === 0 ? (
        <section className={`${CARD} flex flex-col items-start gap-4 p-4 sm:p-6`}>
          <p className="text-ink-soft">{I.movesNone}</p>
          {office ? (
            <WriteLink
              href={`/stock/changes/new?kind=start&item=${id}`}
              className={buttonVariants({ variant: "accent" })}
            >
              {I.start}
            </WriteLink>
          ) : null}
        </section>
      ) : (
        <TableScroll
          label={I.moves}
          head={<CardHead id="moves" title={I.moves} />}
          foot={
            <Pages
              label={I.moves}
              page={moves.page}
              total={moves.total}
              hrefFor={pageHref(`/stock/items/${id}`, {})}
            />
          }
        >
          <Table>
            <thead>
              <tr>
                <Th>{I.day}</Th>
                <Th>{I.what}</Th>
                <Th numeric>{I.change}</Th>
                <Th numeric className="@max-md:hidden">
                  {I.after}
                </Th>
                {costs ? (
                  <Th numeric className="@max-2xl:hidden">
                    {I.worth}
                  </Th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {moves.list.map((m) => {
                const kind = I.kinds[m.kind as keyof typeof I.kinds];
                const name = [
                  m.kind === "count" && m.counted !== null
                    ? I.counted(show.figure(m.counted))
                    : kind,
                  m.paper,
                ]
                  .filter(Boolean)
                  .join(" ");
                const href =
                  costs || ["stock_count", "stock_change", "delivery"].includes(m.source_kind)
                    ? documentOf({ source: m.source_kind, sourceId: m.source_id })
                    : null;
                const change = Number(m.quantity);
                return (
                  <tr key={m.move_id}>
                    <Td className="whitespace-nowrap">{show.shortDay(m.moved_on)}</Td>
                    <Td className="py-1">
                      {href ? (
                        <Link
                          href={href}
                          className="inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline-offset-[3px] hover:underline"
                        >
                          {name}
                        </Link>
                      ) : (
                        <span className="inline-flex min-h-11 items-center">{name}</span>
                      )}
                    </Td>
                    <Td numeric className="font-semibold">
                      {change > 0 ? `+${show.figure(change)}` : show.figure(change)}
                    </Td>
                    <Td numeric className="@max-md:hidden">
                      {show.figure(m.after_quantity)}
                    </Td>
                    {costs ? (
                      <Td numeric className="@max-2xl:hidden">
                        {show.amount(m.value, main)}
                      </Td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </TableScroll>
      )}
    </>
  );
}
