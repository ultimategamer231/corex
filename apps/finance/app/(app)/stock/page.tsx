import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import Link from "next/link";
import { Filters } from "@/components/filters";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PartNote } from "@/components/part-note";
import { WriteLink } from "@/components/reads";
import { NothingYet } from "@/components/selling/list";
import { State } from "@/components/state";
import { StockTabs } from "@/components/stock/tabs";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getBusiness, getShow } from "@/lib/business";
import { getSettings } from "@/lib/org";
import { pageFrom, pageOf } from "@/lib/pages";
import { pageHref } from "@/lib/read-page";
import { amountOf, averageOf, goodsState, isLow, loadGoods } from "@/lib/stock";
import { requireStockPage } from "@/lib/stock-access";
import { words } from "@/words";

const W = words.stock;
export const metadata: Metadata = { title: W.title };
type Props = { searchParams: Promise<{ name?: string; show?: string; page?: string }> };
const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline-offset-[3px] hover:underline";

/** What is on the shelf, what is on its way and, for the office, what it cost (FIN-54). */
export default async function StockPage({ searchParams }: Props) {
  const { supabase, state, keeps, office, costs } = await requireStockPage();
  const [query, show, business, settings] = await Promise.all([
    searchParams,
    getShow(),
    getBusiness(),
    getSettings(),
  ]);
  const main = business.main_currency;
  const [all, [check]] = await Promise.all([
    loadGoods(supabase, todayIso(settings.timezone), costs),
    costs ? supabase.rpc("stock_check").then(rows) : [],
  ]);
  const low = all.filter(isLow).length;
  const below = all.filter((g) => g.quantity < 0).length;
  const name = (query.name ?? "").trim().toLowerCase();
  const which = query.show === "low" || query.show === "below" ? query.show : "all";
  const list = all.filter(
    (g) =>
      (which === "all" || (which === "low" ? isLow(g) : g.quantity < 0)) &&
      [g.name, g.code ?? ""].some((text) => text.toLowerCase().includes(name)),
  );
  const page = pageFrom(query.page);
  const worth = list.reduce((sum, g) => sum + (g.value ?? 0), 0);
  return (
    <>
      <PageHeader
        title={W.title}
        description={costs ? W.about : W.aboutStaff}
        actions={
          keeps && all.length > 0 ? (
            <>
              {office && low > 0 ? (
                <WriteLink
                  href="/stock/orders/new?low=yes"
                  className={buttonVariants({ variant: "secondary" })}
                >
                  {W.orderLow}
                </WriteLink>
              ) : null}
              <WriteLink href="/stock/counts/new" className={buttonVariants({ variant: "accent" })}>
                {W.count}
              </WriteLink>
            </>
          ) : null
        }
      />
      <StockTabs here="goods" costs={costs} />
      {state === "read" ? <PartNote part="stock" /> : null}
      {check && Number(check.list) !== Number(check.ledger) ? (
        <Alert tone="danger" className="mb-5">
          {W.notSame(show.money(check.list, main), show.money(check.ledger, main))}
        </Alert>
      ) : null}
      {below > 0 ? (
        <Alert tone="warning" className="mb-5">
          {W.belowNote(below)}
        </Alert>
      ) : null}
      {all.length === 0 ? (
        <NothingYet title={W.none} about={office ? W.noneAbout : W.noneStaff}>
          {office ? (
            <div className="flex flex-wrap gap-2.5">
              <WriteLink href="/invoices/items" className={buttonVariants({ variant: "accent" })}>
                {W.toItems}
              </WriteLink>
              <WriteLink
                href="/invoices/items/new"
                className={buttonVariants({ variant: "secondary" })}
              >
                {W.addItem}
              </WriteLink>
            </div>
          ) : null}
        </NothingYet>
      ) : (
        <>
          {all.length > 10 || low > 0 || below > 0 || name ? (
            <Filters label={W.filter}>
              <div className="flex w-60 max-w-full flex-col gap-1.5">
                <Label htmlFor="name">{W.search}</Label>
                <Input
                  id="name"
                  name="name"
                  type="search"
                  defaultValue={query.name}
                  maxLength={80}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="show">{W.show}</Label>
                <Select id="show" name="show" defaultValue={which === "all" ? "" : which}>
                  <option value="">{W.shows.all}</option>
                  <option value="low">{W.shows.low}</option>
                  <option value="below">{W.shows.below}</option>
                </Select>
              </div>
            </Filters>
          ) : null}
          {list.length === 0 ? (
            <p className="text-muted">{W.noneHere}</p>
          ) : (
            <TableScroll
              label={W.tabs.goods}
              foot={
                <Pages
                  label={W.tabs.goods}
                  page={page}
                  total={list.length}
                  hrefFor={pageHref("/stock", {
                    name: query.name || undefined,
                    show: which === "all" ? undefined : which,
                  })}
                />
              }
            >
              <Table>
                <thead>
                  <tr>
                    <Th>{W.item}</Th>
                    <Th numeric>{W.quantity}</Th>
                    <Th numeric className="@max-2xl:hidden">
                      {W.coming}
                    </Th>
                    {costs ? (
                      <>
                        <Th numeric className="@max-3xl:hidden">
                          {W.cost}
                        </Th>
                        <Th numeric className="@max-xl:hidden">
                          {W.value}
                        </Th>
                      </>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {pageOf(list, page).map((g) => {
                    const sign = goodsState(g);
                    const average = averageOf(g);
                    return (
                      <tr key={g.id}>
                        <Td className="py-1">
                          <Link className={link} href={`/stock/items/${g.id}`}>
                            {g.name}
                          </Link>
                          {sign ? (
                            <State look={sign.look} className="my-1 ml-2.5">
                              {sign.label}
                            </State>
                          ) : null}
                          {g.code ? (
                            <span className="block pb-2 text-sm text-muted">{g.code}</span>
                          ) : null}
                        </Td>
                        <Td numeric className="font-semibold">
                          {amountOf(show, g.quantity, g.unit)}
                        </Td>
                        <Td numeric className="@max-2xl:hidden">
                          {g.coming > 0 ? show.figure(g.coming) : ""}
                        </Td>
                        {costs ? (
                          <>
                            <Td numeric className="@max-3xl:hidden">
                              {average === null ? "" : show.amount(average, main)}
                            </Td>
                            <Td numeric className="@max-xl:hidden">
                              {show.money(g.value, main)}
                            </Td>
                          </>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
                {costs ? (
                  <tfoot className="@max-xl:hidden">
                    <tr>
                      <Td>{W.total}</Td>
                      <Td />
                      <Td className="@max-2xl:hidden" />
                      <Td className="@max-3xl:hidden" />
                      <Td numeric>{show.money(worth, main)}</Td>
                    </tr>
                  </tfoot>
                ) : null}
              </Table>
            </TableScroll>
          )}
        </>
      )}
    </>
  );
}
