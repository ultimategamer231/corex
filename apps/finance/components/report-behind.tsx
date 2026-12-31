import Link from "next/link";
import type { Show } from "@/lib/show";
import { words } from "@/words";
import { PagesView } from "./pages-view";
import { Table, TableScroll, Td, Th } from "./table";

const W = words.reports;

export type BehindRow = {
  key: string;
  /** None for work that still waits on this device. */
  number: number | null;
  date: string;
  what: string;
  memo: string | null;
  contact: string | null;
  amount: number;
  /** The document, or the entry when there is none. */
  href: string;
};

/** The entries that make one figure, a page at a time, with what all of them come to (FIN-30). */
export function BehindTable({
  list,
  sum,
  currency,
  show,
  page,
  total,
  hrefFor,
}: {
  list: BehindRow[];
  sum: number;
  currency: string;
  show: Show;
  page: number;
  total: number;
  hrefFor: (page: number) => string;
}) {
  const kinds: Record<string, string> = words.books.kinds;
  return list.length === 0 ? (
    <p className="text-muted">{W.behindNone}</p>
  ) : (
    <TableScroll
      label={W.behind}
      foot={<PagesView show={show} label={W.behind} page={page} total={total} hrefFor={hrefFor} />}
    >
      <Table>
        <thead>
          <tr>
            <Th>{W.date}</Th>
            <Th>{W.what}</Th>
            <Th className="@max-2xl:hidden">{W.who}</Th>
            <Th className="@max-xl:hidden">{W.entry}</Th>
            <Th numeric>{W.amount}</Th>
          </tr>
        </thead>
        <tbody>
          {list.map((e) => {
            const kind = kinds[e.what] ?? words.books.kinds.other;
            return (
              <tr key={e.key}>
                <Td className="whitespace-nowrap">{show.day(e.date)}</Td>
                <Td className="py-0">
                  <Link
                    href={e.href}
                    className="inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline underline-offset-[3px] hover:decoration-2"
                  >
                    {e.memo ?? e.contact ?? kind}
                  </Link>
                </Td>
                <Td className="@max-2xl:hidden">{e.contact}</Td>
                <Td className="py-0 @max-xl:hidden">
                  {e.number === null ? null : (
                    <Link
                      href={`/journal/${e.number}`}
                      className="inline-flex min-h-11 min-w-11 items-center whitespace-nowrap text-ink-soft underline decoration-border-strong underline-offset-4 hover:text-primary"
                    >
                      {W.openEntry(show.count(e.number))}
                    </Link>
                  )}
                </Td>
                <Td numeric>{show.amount(e.amount, currency)}</Td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <Td colSpan={2}>{W.behindTotal}</Td>
            <Td className="@max-2xl:hidden" />
            <Td className="@max-xl:hidden" />
            <Td numeric>{show.amount(sum, currency)}</Td>
          </tr>
        </tfoot>
      </Table>
    </TableScroll>
  );
}
