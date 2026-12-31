import { rows } from "@corex/product/queries";
import Link from "next/link";
import { CARD } from "@/components/card";
import { Pages } from "@/components/pages";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { timeText } from "@/lib/hours";
import { wholeMonth } from "@/lib/hours-view";
import { pageOf } from "@/lib/pages";
import { pageHref } from "@/lib/read-page";
import type { FinanceDb } from "@/lib/supabase";
import { words } from "@/words";

const W = words.hours;
const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline-offset-[3px] hover:underline";

/** The hours of one month in one line for each person. */
export async function PeopleHours({
  db,
  month: of,
  page,
  names,
}: {
  db: FinanceDb;
  month: string;
  page: number;
  names: Map<string, string>;
}) {
  const { from, to } = wholeMonth(of);
  const totals = rows(await db.rpc("hours_totals", { p_from: from, p_to: to }))
    .map((t) => ({ ...t, name: names.get(t.employee_id) ?? "" }))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (totals.length === 0)
    return <p className={`${CARD} px-4 py-5 text-muted sm:px-6`}>{W.none}</p>;
  const sum = (key: "minutes" | "waiting" | "unbilled" | "unpaid") =>
    totals.reduce((s, t) => s + Number(t[key]), 0);
  const time = (minutes: number) => (minutes > 0 ? timeText(minutes) : "");
  return (
    <TableScroll
      label={W.tabs.people}
      foot={
        <Pages
          label={W.tabs.people}
          page={page}
          total={totals.length}
          hrefFor={pageHref("/hours", { show: "people", month: of })}
        />
      }
    >
      <Table>
        <thead>
          <tr>
            <Th>{W.person}</Th>
            <Th numeric>{W.approvedTime}</Th>
            <Th numeric className="@max-lg:hidden">
              {W.waitingTime}
            </Th>
            <Th numeric className="@max-xl:hidden">
              {W.unbilled}
            </Th>
            <Th numeric className="@max-2xl:hidden">
              {W.unpaid}
            </Th>
          </tr>
        </thead>
        <tbody>
          {pageOf(totals, page).map((t) => (
            <tr key={t.employee_id}>
              <Td className="py-1">
                <Link className={link} href={`/hours?month=${of}&employee=${t.employee_id}`}>
                  {t.name}
                </Link>
              </Td>
              <Td numeric className="font-semibold">
                {time(Number(t.minutes))}
              </Td>
              <Td numeric className="@max-lg:hidden">
                {time(Number(t.waiting))}
              </Td>
              <Td numeric className="@max-xl:hidden">
                {time(Number(t.unbilled))}
              </Td>
              <Td numeric className="@max-2xl:hidden">
                {time(Number(t.unpaid))}
              </Td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <Td>{W.total}</Td>
            <Td numeric>{time(sum("minutes"))}</Td>
            <Td numeric className="@max-lg:hidden">
              {time(sum("waiting"))}
            </Td>
            <Td numeric className="@max-xl:hidden">
              {time(sum("unbilled"))}
            </Td>
            <Td numeric className="@max-2xl:hidden">
              {time(sum("unpaid"))}
            </Td>
          </tr>
        </tfoot>
      </Table>
    </TableScroll>
  );
}
