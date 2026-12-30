import Link from "next/link";
import { Pages } from "@/components/pages";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getBusiness, getShow } from "@/lib/business";
import { readPage } from "@/lib/read-page";
import type { FinanceDb } from "@/lib/supabase";
import { words } from "@/words";

const W = words.taxes;
const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline-offset-[3px] hover:underline";

type Line = { source: string; side: string; document_id: string | null; entry_id: string };
/** An invoice, bill or money entry opens itself; everything else its page in the journal. */
const hrefOf = ({ source, side, document_id: id, entry_id: entry }: Line) =>
  !id || source === "other"
    ? `/journal/${entry}`
    : source === "money"
      ? `/transactions/${id}`
      : `/${side === "sold" ? "invoices" : "bills"}/${id}`;

/** The entries behind the figures: of a return, or everything up to a day that waits for one. */
export async function TaxEntries({
  db,
  of,
  page: asked,
  hrefFor,
}: {
  db: FinanceDb;
  of: { returnId: string } | { to: string; firstDay: string };
  page: number;
  hrefFor: (page: number) => string;
}) {
  const [show, { main_currency: main }, { list, total, page }] = await Promise.all([
    getShow(),
    getBusiness(),
    readPage(asked, (from, to) => {
      const query = db
        .from("tax_lines")
        .select(
          "id, entry_id, entry_date, side, source, document_id, net_minor, tax_minor, cost_tax_minor, counterparties(name)",
          { count: "exact" },
        );
      return (
        "returnId" in of
          ? query.eq("return_id", of.returnId)
          : query
              .is("return_id", null)
              .lte("entry_date", of.to)
              // The same as in_a_return(): what had no tax before the first return is in none.
              .or(`tax_minor.neq.0,cost_tax_minor.neq.0,entry_date.gte.${of.firstDay}`)
      )
        .order("entry_date", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to);
    }),
  ]);
  const tax = (minor: number) => (minor ? show.amount(minor, main) : "");
  return (
    <section aria-labelledby="entries">
      <h2 id="entries" className="font-display text-[19px] font-bold">
        {W.entries}
      </h2>
      <p className="mb-3 text-muted">{total > 0 ? W.entriesAbout : W.entriesNone}</p>
      {total > 0 ? (
        <TableScroll
          label={W.entries}
          foot={<Pages label={W.entries} page={page} total={total} hrefFor={hrefFor} />}
        >
          <Table>
            <thead>
              <tr>
                <Th className="@max-xl:hidden">{W.day}</Th>
                <Th>{W.what}</Th>
                <Th className="@max-2xl:hidden">{W.who}</Th>
                <Th numeric className="@max-2xl:hidden">
                  {W.net}
                </Th>
                <Th numeric>{W.collected}</Th>
                <Th numeric>{W.paidShort}</Th>
              </tr>
            </thead>
            <tbody>
              {list.map((l) => (
                <tr key={l.id}>
                  <Td className="whitespace-nowrap @max-xl:hidden">{show.day(l.entry_date)}</Td>
                  <Td className="py-1.5">
                    <Link className={link} href={hrefOf(l)}>
                      {
                        W.sources[
                          l.source === "money" && l.side === "bought"
                            ? "money_out"
                            : (l.source as keyof typeof W.sources)
                        ]
                      }
                    </Link>
                    <span className="block text-sm text-ink-soft @2xl:hidden">
                      {l.counterparties?.name}
                    </span>
                    <span className="block pb-1 text-sm text-muted @xl:hidden">
                      {show.shortDay(l.entry_date)}
                    </span>
                  </Td>
                  <Td className="@max-2xl:hidden">{l.counterparties?.name}</Td>
                  <Td numeric className="@max-2xl:hidden">
                    {show.amount(l.net_minor, main)}
                  </Td>
                  <Td numeric>{l.side === "sold" ? tax(l.tax_minor) : ""}</Td>
                  <Td numeric>{l.side === "bought" ? tax(l.tax_minor) : ""}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableScroll>
      ) : null}
    </section>
  );
}
