import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PartNote } from "@/components/part-note";
import { WriteLink } from "@/components/reads";
import { NothingYet } from "@/components/selling/list";
import { State } from "@/components/state";
import { StockTabs } from "@/components/stock/tabs";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getShow } from "@/lib/business";
import { pageFrom } from "@/lib/pages";
import { openedAt, pageHref, readPage } from "@/lib/read-page";
import { requireStockPage } from "@/lib/stock-access";
import type { ChangeKind } from "@/lib/stock-schema";
import { words } from "@/words";

const W = words.stock;
const C = W.changes;
export const metadata: Metadata = { title: W.tabs.changes };
type Props = { searchParams: Promise<{ page?: string; at?: string }> };

/** What broke, was used or taken home, and what was there at the start. Staff see what was lost. */
export default async function ChangesPage({ searchParams }: Props) {
  const { supabase, state, keeps, costs } = await requireStockPage();
  const [query, show] = await Promise.all([searchParams, getShow()]);
  const at = openedAt(query.at);
  const { list, page, total } = await readPage(pageFrom(query.page), (from, to) =>
    supabase
      .from("stock_changes")
      .select("id, kind, changed_on, note, status, created_name", { count: "exact" })
      .lte("created_at", at)
      .order("changed_on", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to),
  );
  const add = keeps ? (
    <WriteLink href="/stock/changes/new" className={buttonVariants({ variant: "accent" })}>
      {C.add}
    </WriteLink>
  ) : null;
  return (
    <>
      <PageHeader title={W.tabs.changes} actions={add} />
      <StockTabs here="changes" costs={costs} />
      {state === "read" ? <PartNote part="stock" /> : null}
      {list.length === 0 ? (
        <NothingYet title={C.none} about={C.noneAbout}>
          {add}
        </NothingYet>
      ) : (
        <TableScroll
          label={W.tabs.changes}
          foot={
            <Pages
              label={W.tabs.changes}
              page={page}
              total={total}
              hrefFor={pageHref("/stock/changes", {}, { at })}
            />
          }
        >
          <Table>
            <thead>
              <tr>
                <Th>{C.day}</Th>
                <Th>{C.kind}</Th>
                <Th className="@max-2xl:hidden">{C.note}</Th>
                <Th className="@max-xl:hidden">{C.by}</Th>
              </tr>
            </thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id}>
                  <Td className="py-1">
                    <Link
                      href={`/stock/changes/${c.id}`}
                      className="inline-flex min-h-11 min-w-11 items-center font-medium whitespace-nowrap text-primary underline-offset-[3px] hover:underline"
                    >
                      {show.day(c.changed_on)}
                    </Link>
                  </Td>
                  <Td>
                    {C.kindsShort[c.kind as ChangeKind]}
                    {c.status === "void" ? (
                      <State look="quiet" className="ml-2">
                        {C.state.void}
                      </State>
                    ) : null}
                  </Td>
                  <Td className="@max-2xl:hidden">{c.note}</Td>
                  <Td className="@max-xl:hidden">{c.created_name}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableScroll>
      )}
    </>
  );
}
