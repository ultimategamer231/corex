import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-head";
import { BehindTable } from "@/components/report-behind";
import { getBusiness, getShow } from "@/lib/business";
import { documentOf } from "@/lib/journal-entry";
import { pageFrom } from "@/lib/pages";
import { pageHref } from "@/lib/read-page";
import { entriesBehind, nameBehind } from "@/lib/report/behind";
import { behindHead, readBehind } from "@/lib/report/behind-request";
import { isReport, type ReportParams } from "@/lib/report-request";
import { READERS } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.reports;
export const metadata: Metadata = { title: W.behind };

type Props = { params: Promise<{ report: string }>; searchParams: Promise<ReportParams> };

/** Everything that makes one figure, down to the entry and the document (FIN-30). */
export default async function BehindPage({ params, searchParams }: Props) {
  const { supabase } = await requireRoles(READERS);
  const [{ report }, query, business, show] = await Promise.all([
    params,
    searchParams,
    getBusiness(),
    getShow(),
  ]);
  const asked = readBehind(report, query);
  if (!isReport(report) || !asked) notFound();
  const [found, name] = await Promise.all([
    entriesBehind(supabase, report, asked, pageFrom(query.page)),
    nameBehind(supabase, report, asked, business.kind),
  ]);
  if (!found) notFound();
  const { list, total, page, sum } = found;
  const currency = business.main_currency;
  const choices = { ...query, page: undefined };
  return (
    <>
      <PageHeader
        title={name ?? W.behind}
        {...behindHead(report, asked, { currency, kind: business.kind }, show)}
      />
      <BehindTable
        list={list.map((e) => ({
          key: e.entry_id,
          number: e.entry_no,
          date: e.entry_date,
          what: e.source_kind,
          memo: e.memo,
          contact: e.contact,
          amount: e.amount,
          href:
            documentOf({ source: e.source_kind, sourceId: e.source_id }) ??
            `/journal/${e.entry_no}`,
        }))}
        sum={sum}
        currency={currency}
        show={show}
        page={page}
        total={total}
        hrefFor={pageHref(`/reports/${report}/entries`, choices)}
      />
    </>
  );
}
