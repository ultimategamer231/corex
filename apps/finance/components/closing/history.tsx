import { CardHead, Card } from "@/components/card";
import { Pages } from "@/components/pages";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { localDay } from "@/lib/bank/data";
import { momentText, monthHref, type ReportLine } from "@/lib/closing";
import { pageOf } from "@/lib/pages";
import { pageHref } from "@/lib/read-page";
import type { Show } from "@/lib/show";
import { words } from "@/words";
import Link from "next/link";

const W = words.closing;

/** Every time the figures of a month were kept, the newest first (FIN-32). */
export async function KeptList({
  reports,
  month,
  page,
  show,
}: {
  reports: ReportLine[];
  month: string;
  page: number;
  show: Show;
}) {
  if (reports.length === 0) return null;
  const list = await Promise.all(
    pageOf(reports, page).map(async (r) => ({ ...r, when: await momentText(r.made_at, show) })),
  );
  const name = show.month(month);
  return (
    <TableScroll
      label={W.times}
      head={
        <CardHead id="reports" title={W.times}>
          <p className="w-full text-[15px] text-muted">{W.timesAbout}</p>
        </CardHead>
      }
      foot={
        <Pages
          label={W.times}
          page={page}
          total={reports.length}
          hrefFor={pageHref(monthHref(month), {})}
        />
      }
    >
      <Table>
        <thead>
          <tr>
            <Th>{W.version}</Th>
            <Th>{W.when}</Th>
            <Th className="@max-xl:hidden">{W.who}</Th>
            <Th>{W.cause}</Th>
          </tr>
        </thead>
        <tbody>
          {list.map((r) => (
            <tr key={r.id}>
              <Td className="py-0">
                <Link
                  href={`${monthHref(month)}/kept/${r.id}`}
                  aria-label={W.openReport(r.version, name)}
                  className="inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline underline-offset-[3px] hover:decoration-2"
                >
                  {r.version}
                </Link>
              </Td>
              <Td>{r.when}</Td>
              <Td className="@max-xl:hidden">{r.made_name || W.byItself}</Td>
              <Td>{W.causes[r.cause]}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </TableScroll>
  );
}

/** Who opened the month again and why, and who asked for it. */
export async function OpenedList({
  openings,
  requests,
  show,
}: {
  openings: { id: string; reason: string; opened_name: string; opened_at: string }[];
  requests: {
    id: string;
    state: string;
    reason: string;
    asked_name: string;
    asked_at: string;
    answer: string | null;
    answered_name: string | null;
  }[];
  show: Show;
}) {
  const day = async (at: string) => show.day(await localDay(at));
  const list = await Promise.all([
    ...openings.map(async (o) => ({
      id: o.id,
      at: o.opened_at,
      who: W.openingLine(o.opened_name, await day(o.opened_at)),
      reason: o.reason,
      answer: null as string | null,
    })),
    ...requests.map(async (r) => ({
      id: r.id,
      at: r.asked_at,
      who: W.askedLine(r.asked_name, await day(r.asked_at)),
      reason: r.reason,
      answer:
        r.state === "declined"
          ? [W.declinedLine(r.answered_name ?? ""), r.answer].filter(Boolean).join(": ")
          : null,
    })),
  ]);
  if (list.length === 0) return null;
  return (
    <Card aria-labelledby="openings">
      <CardHead id="openings" title={W.openings} line />
      <ul className="divide-y divide-border">
        {list
          .sort((a, b) => b.at.localeCompare(a.at))
          .map((o) => (
            <li key={o.id} className="px-4 py-3 sm:px-6">
              <p className="font-semibold">{o.who}</p>
              <p className="text-ink-soft">{o.reason}</p>
              {o.answer ? <p className="mt-1 text-ink-soft">{o.answer}</p> : null}
            </li>
          ))}
      </ul>
    </Card>
  );
}
