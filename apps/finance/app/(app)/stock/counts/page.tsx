import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PartNote } from "@/components/part-note";
import { WriteLink } from "@/components/reads";
import { NothingYet } from "@/components/selling/list";
import { StockTabs } from "@/components/stock/tabs";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getShow } from "@/lib/business";
import { pageFrom } from "@/lib/pages";
import { openedAt, pageHref, readPage } from "@/lib/read-page";
import { requireStockPage } from "@/lib/stock-access";
import { words } from "@/words";

const W = words.stock;
const C = W.counts;
export const metadata: Metadata = { title: W.tabs.counts };
type Props = { searchParams: Promise<{ page?: string; at?: string }> };

export default async function CountsPage({ searchParams }: Props) {
  const { supabase, state, keeps, costs } = await requireStockPage();
  const [query, show] = await Promise.all([searchParams, getShow()]);
  const at = openedAt(query.at);
  const { list, page, total } = await readPage(pageFrom(query.page), (from, to) =>
    supabase
      .from("stock_counts")
      .select("id, counted_on, note, created_name", { count: "exact" })
      .lte("created_at", at)
      .order("counted_on", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to),
  );
  const add = keeps ? (
    <WriteLink href="/stock/counts/new" className={buttonVariants({ variant: "accent" })}>
      {C.add}
    </WriteLink>
  ) : null;
  return (
    <>
      <PageHeader title={W.tabs.counts} description={C.noneAbout} actions={add} />
      <StockTabs here="counts" costs={costs} />
      {state === "read" ? <PartNote part="stock" /> : null}
      {list.length === 0 ? (
        <NothingYet title={C.none} about={C.noneAbout}>
          {add}
        </NothingYet>
      ) : (
        <TableScroll
          label={W.tabs.counts}
          foot={
            <Pages
              label={W.tabs.counts}
              page={page}
              total={total}
              hrefFor={pageHref("/stock/counts", {}, { at })}
            />
          }
        >
          <Table>
            <thead>
              <tr>
                <Th>{C.day}</Th>
                <Th>{C.by}</Th>
                <Th className="@max-xl:hidden">{C.note}</Th>
              </tr>
            </thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id}>
                  <Td className="py-1">
                    <Link
                      href={`/stock/counts/${c.id}`}
                      className="inline-flex min-h-11 min-w-11 items-center font-medium whitespace-nowrap text-primary underline-offset-[3px] hover:underline"
                    >
                      {show.day(c.counted_on)}
                    </Link>
                  </Td>
                  <Td>{c.created_name}</Td>
                  <Td className="@max-xl:hidden">{c.note}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableScroll>
      )}
    </>
  );
}
