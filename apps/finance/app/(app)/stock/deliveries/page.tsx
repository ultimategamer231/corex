import { todayIso } from "@corex/product/format";
import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { CARD, CardHead } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PartNote } from "@/components/part-note";
import { WriteLink } from "@/components/reads";
import { State } from "@/components/state";
import { StockTabs } from "@/components/stock/tabs";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getShow } from "@/lib/business";
import { getSettings } from "@/lib/org";
import { pageFrom, pageOf } from "@/lib/pages";
import { pageHref, readPage } from "@/lib/read-page";
import { type CameLine, loadExpected, orderState, ordersOf } from "@/lib/stock";
import { requireStockPage } from "@/lib/stock-access";
import { words } from "@/words";

const W = words.stock;
const D = W.deliveries;
export const metadata: Metadata = { title: W.tabs.deliveries };
type Props = { searchParams: Promise<{ page?: string; way?: string }> };

/** What is on its way, and what came. Both without prices, for who takes it in (FIN-105). */
export default async function DeliveriesPage({ searchParams }: Props) {
  const { supabase, state, keeps, office, costs } = await requireStockPage();
  const [query, show, settings] = await Promise.all([searchParams, getShow(), getSettings()]);
  const today = todayIso(settings.timezone);
  const [expected, came] = await Promise.all([
    loadExpected(supabase).then((lines) => ordersOf(lines).filter((o) => o.open > 0)),
    readPage(pageFrom(query.page), (from, to) =>
      supabase
        .rpc("goods_came", {}, { count: "exact" })
        .order("came_on", { ascending: false })
        .order("id")
        .range(from, to),
    ),
  ]);
  const way = pageFrom(query.way);
  return (
    <>
      <PageHeader
        title={W.tabs.deliveries}
        description={D.noneAbout}
        actions={
          office ? (
            <WriteLink
              href="/stock/deliveries/new"
              className={buttonVariants({ variant: "secondary" })}
            >
              {D.withoutOrder}
            </WriteLink>
          ) : null
        }
      />
      <StockTabs here="deliveries" costs={costs} />
      {state === "read" ? <PartNote part="stock" /> : null}
      <section aria-labelledby="expected" className={`${CARD} mb-5 overflow-hidden`}>
        <CardHead id="expected" title={D.expected} line />
        {expected.length === 0 ? (
          <p className="px-4 py-5 text-muted sm:px-6">{D.expectedNone}</p>
        ) : (
          <>
            <ul className="divide-y divide-border">
              {pageOf(expected, way).map((o) => {
                const sign = orderState({ status: "sent", expected_on: o.expected }, today);
                return (
                  <li
                    key={o.id}
                    className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 sm:px-6"
                  >
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2.5 font-semibold">
                        {o.supplier}
                        <State look={sign.look}>{sign.label}</State>
                      </p>
                      <p className="text-sm text-muted">
                        {[
                          o.number,
                          o.expected && `${W.orders.expected} ${show.day(o.expected)}`,
                          W.orders.linesOpen(o.open),
                        ]
                          .filter(Boolean)
                          .join(", ")}
                      </p>
                    </div>
                    {keeps ? (
                      <WriteLink
                        href={`/stock/deliveries/new?order=${o.id}`}
                        className={buttonVariants({ variant: "primary" })}
                        aria-label={`${D.add}, ${o.number}`}
                      >
                        {D.add}
                      </WriteLink>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            <Pages
              label={D.expected}
              page={way}
              total={expected.length}
              hrefFor={(n) => `/stock/deliveries?way=${n}`}
            />
          </>
        )}
      </section>
      {came.total === 0 ? null : (
        <TableScroll
          label={D.came}
          head={<CardHead id="came" title={D.came} />}
          foot={
            <Pages
              label={D.came}
              page={came.page}
              total={came.total}
              hrefFor={pageHref("/stock/deliveries", {})}
            />
          }
        >
          <Table>
            <thead>
              <tr>
                <Th>{D.day}</Th>
                <Th>{D.supplier}</Th>
                <Th className="@max-2xl:hidden">{W.changes.goods}</Th>
                <Th className="@max-xl:hidden">{D.bill}</Th>
              </tr>
            </thead>
            <tbody>
              {came.list.map((d) => {
                const lines = (d.lines ?? []) as unknown as CameLine[];
                const sign = billSign(d.status, Number(d.unbilled));
                return (
                  <tr key={d.id}>
                    <Td className="py-1">
                      <Link
                        href={`/stock/deliveries/${d.id}`}
                        className="inline-flex min-h-11 min-w-11 items-center font-medium whitespace-nowrap text-primary underline-offset-[3px] hover:underline"
                      >
                        {show.day(d.came_on)}
                      </Link>
                    </Td>
                    <Td>
                      {d.supplier}
                      <span className="mt-1 block @xl:hidden">
                        <State look={sign.look}>{sign.label}</State>
                      </span>
                    </Td>
                    <Td className="@max-2xl:hidden">{firstOf(lines)}</Td>
                    <Td className="@max-xl:hidden">
                      <State look={sign.look}>{sign.label}</State>
                    </Td>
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

const billSign = (status: string, unbilled: number) =>
  status === "void"
    ? { look: "quiet" as const, label: D.state.void }
    : unbilled > 0
      ? { look: "waits" as const, label: D.billWaits }
      : { look: "done" as const, label: D.billHere };

function firstOf(lines: CameLine[]) {
  const [first] = lines;
  return first ? D.firstOf(first.description, lines.length - 1) : "";
}
