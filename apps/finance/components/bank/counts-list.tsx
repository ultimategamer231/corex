import Link from "next/link";
import { Pages } from "@/components/pages";
import { Table, TableScroll, Td, Th } from "@/components/table";
import type { AccountRow } from "@/lib/finance";
import { pageHref, readPage } from "@/lib/read-page";
import type { Show } from "@/lib/show";
import type { FinanceDb } from "@/lib/supabase";
import { words } from "@/words";
import { LINK } from "./lists";

const W = words.bank;

/** The counts of a cash box, the newest first. */
export async function CountsList({
  db,
  account,
  page,
  show,
  choices,
}: {
  db: FinanceDb;
  account: AccountRow;
  page: number;
  show: Show;
  choices: Record<string, string | undefined>;
}) {
  const {
    list,
    total,
    page: at,
  } = await readPage(page, (from, to) =>
    db
      .from("cash_counts")
      .select("id, day, counted_minor, difference_minor, counted_name", { count: "exact" })
      .eq("account_id", account.id)
      .order("day", { ascending: false })
      .order("counted_at", { ascending: false })
      .order("id")
      .range(from, to),
  );
  if (total === 0) return null;
  return (
    <TableScroll
      label={W.counts}
      className="mt-6"
      head={<h2 className="px-4 pt-4 font-display text-[19px] font-bold sm:px-6">{W.counts}</h2>}
      foot={
        <Pages
          label={W.counts}
          page={at}
          total={total}
          hrefFor={pageHref(`/accounts/${account.id}`, choices, { name: "counts" })}
        />
      }
    >
      <Table>
        <thead>
          <tr>
            <Th>{W.date}</Th>
            <Th className="@max-xl:hidden">{W.by}</Th>
            <Th numeric>{W.counted}</Th>
            <Th numeric>{W.difference}</Th>
          </tr>
        </thead>
        <tbody>
          {list.map((c) => (
            <tr key={c.id}>
              <Td className="py-1">
                <Link href={`/accounts/${account.id}/counts/${c.id}`} className={LINK}>
                  {show.day(c.day)}
                </Link>
              </Td>
              <Td className="@max-xl:hidden">{c.counted_name}</Td>
              <Td numeric>{show.money(c.counted_minor, account.currency)}</Td>
              <Td numeric>
                {Number(c.difference_minor) === 0
                  ? W.noDifference
                  : show.money(c.difference_minor, account.currency)}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </TableScroll>
  );
}
