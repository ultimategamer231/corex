import { isUuid } from "@corex/product/ids";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getBusiness, getShow } from "@/lib/business";
import { documentOf } from "@/lib/journal";
import { pageFrom } from "@/lib/pages";
import { pageHref } from "@/lib/read-page";
import { entriesBehind, nameBehind } from "@/lib/report/behind";
import { CHOICES, isReport, type ReportParams } from "@/lib/report-request";
import { realDay } from "@/lib/report/period";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.reports;
export const metadata: Metadata = { title: W.behind };

type Props = { params: Promise<{ report: string }>; searchParams: Promise<ReportParams> };

/** Everything that makes one figure, down to the entry and the document (FIN-30). */
export default async function BehindPage({ params, searchParams }: Props) {
  const { supabase } = await requireRoles(MANAGER);
  const [{ report }, query, business, show] = await Promise.all([
    params,
    searchParams,
    getBusiness(),
    getShow(),
  ]);
  const [from, to] = [realDay(query.from), realDay(query.to)];
  const id = query.id === "none" ? null : query.id;
  if (!isReport(report) || !from || !to || id === undefined || (id !== null && !isUuid(id)))
    notFound();
  const basis = query.basis === "paid" ? "paid" : "billed";
  const without = query.yearend === "without" && Boolean(CHOICES[report].yearEnd);
  const part = without
    ? "without_year_end"
    : query.part && /^[a-z]+$/.test(query.part)
      ? query.part
      : null;
  const [found, name] = await Promise.all([
    entriesBehind(
      supabase,
      report,
      { id, period: { from, to }, basis, part },
      pageFrom(query.page),
    ),
    nameBehind(supabase, report, id),
  ]);
  if (!found) notFound();
  const { list, total, page, sum } = found;
  const currency = business.main_currency;
  const { of, basis: hasBasis } = CHOICES[report];
  const choices = { ...query, page: undefined };
  const kinds: Record<string, string> = words.books.kinds;
  return (
    <>
      <PageHeader
        title={name ?? W.behind}
        back={{
          href:
            of === "day"
              ? `/reports/${report}?day=${to}${without ? "&yearend=without" : ""}`
              : pageHref(`/reports/${report}`, {
                  period: "own",
                  from,
                  to,
                  basis: hasBasis ? basis : undefined,
                  yearend: without ? "without" : undefined,
                })(1),
          label: W.names[report],
        }}
        description={[
          of === "day" ? W.on(show.day(to)) : W.between(show.day(from), show.day(to)),
          W.inCurrency(currency),
          ...(hasBasis ? [W.basisAbout[basis]] : []),
          ...(without ? [words.closing.withoutAbout] : []),
        ].join(", ")}
      />
      {list.length === 0 ? (
        <p className="text-muted">{W.behindNone}</p>
      ) : (
        <TableScroll
          label={W.behind}
          foot={
            <Pages
              label={W.behind}
              page={page}
              total={total}
              hrefFor={pageHref(`/reports/${report}/entries`, choices)}
            />
          }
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
                const kind = kinds[e.source_kind] ?? words.books.kinds.other;
                const document = documentOf({ source: e.source_kind, sourceId: e.source_id });
                return (
                  <tr key={e.entry_id}>
                    <Td className="whitespace-nowrap">{show.day(e.entry_date)}</Td>
                    <Td className="py-0">
                      <Link
                        href={document ?? `/journal/${e.entry_id}`}
                        className="inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline underline-offset-[3px] hover:decoration-2"
                      >
                        {e.memo ?? e.contact ?? kind}
                      </Link>
                    </Td>
                    <Td className="@max-2xl:hidden">{e.contact}</Td>
                    <Td className="py-0 @max-xl:hidden">
                      <Link
                        href={`/journal/${e.entry_id}`}
                        className="inline-flex min-h-11 min-w-11 items-center text-ink-soft underline decoration-border-strong underline-offset-4 hover:text-primary"
                      >
                        {W.openEntry(show.count(e.entry_no))}
                      </Link>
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
      )}
    </>
  );
}
