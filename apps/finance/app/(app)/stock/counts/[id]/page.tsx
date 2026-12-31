import { isUuid } from "@corex/product/ids";
import { rows, selectAll } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getBusiness, getShow } from "@/lib/business";
import { pageFrom, pageOf } from "@/lib/pages";
import { pageHref } from "@/lib/read-page";
import { amountOf } from "@/lib/stock";
import { requireStockPage } from "@/lib/stock-access";
import { words } from "@/words";

const W = words.stock;
const C = W.counts;
export const metadata: Metadata = { title: C.form };
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string; done?: string }>;
};

/** What was counted on one day, beside what the list said, and what the difference is worth. */
export default async function CountPage({ params, searchParams }: Props) {
  const { supabase, costs } = await requireStockPage();
  const [{ id }, query, show, business] = await Promise.all([
    params,
    searchParams,
    getShow(),
    getBusiness(),
  ]);
  if (!isUuid(id)) notFound();
  const [count, lines] = await Promise.all([
    supabase
      .from("stock_counts")
      .select("id, counted_on, note, created_name")
      .eq("id", id)
      .maybeSingle()
      .then(rows),
    selectAll((from, to) =>
      supabase.rpc("moves_of", { p_source_id: id }).order("name").order("move_id").range(from, to),
    ),
  ]);
  if (!count) notFound();
  const page = pageFrom(query.page);
  const main = business.main_currency;
  const worth = lines.reduce((sum, l) => sum + Number(l.value ?? 0), 0);
  return (
    <>
      <PageHeader
        title={C.title(show.day(count.counted_on))}
        back={{ href: "/stock/counts", label: W.tabs.counts }}
        description={[count.created_name && `${C.by} ${count.created_name}`, count.note]
          .filter(Boolean)
          .join(". ")}
      />
      {query.done === "saved" ? (
        <Alert tone="success" className="mb-5">
          {C.saved}
        </Alert>
      ) : null}
      <TableScroll
        label={C.items}
        foot={
          <Pages
            label={C.items}
            page={page}
            total={lines.length}
            hrefFor={pageHref(`/stock/counts/${id}`, {})}
          />
        }
      >
        <Table>
          <thead>
            <tr>
              <Th>{C.item}</Th>
              <Th numeric className="@max-lg:hidden">
                {C.wasList}
              </Th>
              <Th numeric>{C.counted}</Th>
              <Th numeric>{C.difference}</Th>
              {costs ? (
                <Th numeric className="@max-2xl:hidden">
                  {C.value}
                </Th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {pageOf(lines, page).map((l) => {
              const off = Number(l.quantity);
              return (
                <tr key={l.move_id}>
                  <Td className="py-1">
                    <Link
                      href={`/stock/items/${l.item_id}`}
                      className="inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline-offset-[3px] hover:underline"
                    >
                      {l.name}
                    </Link>
                  </Td>
                  <Td numeric className="@max-lg:hidden">
                    {show.figure(l.expected)}
                  </Td>
                  <Td numeric>{amountOf(show, l.counted, l.unit)}</Td>
                  <Td numeric className={off === 0 ? "text-muted" : "font-semibold"}>
                    {off === 0 ? C.same : off > 0 ? `+${show.figure(off)}` : show.figure(off)}
                  </Td>
                  {costs ? (
                    <Td numeric className="@max-2xl:hidden">
                      {off === 0 ? "" : show.amount(l.value, main)}
                    </Td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
          {costs ? (
            <tfoot className="@max-2xl:hidden">
              <tr>
                <Td>{W.total}</Td>
                <Td className="@max-lg:hidden" />
                <Td />
                <Td />
                <Td numeric>{show.money(worth, main)}</Td>
              </tr>
            </tfoot>
          ) : null}
        </Table>
      </TableScroll>
      <p className="mt-3 max-w-2xl text-sm text-muted">{C.earlier}</p>
    </>
  );
}
