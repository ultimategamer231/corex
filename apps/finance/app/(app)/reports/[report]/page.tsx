import { rows } from "@corex/product/queries";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { ReportChoices } from "@/components/report-choices";
import { ReportSheet } from "@/components/report-view";
import { getBusiness } from "@/lib/business";
import { loadAccounts } from "@/lib/finance";
import { pageFrom } from "@/lib/pages";
import { partState } from "@/lib/parts";
import { pageHref } from "@/lib/read-page";
import { loadReport } from "@/lib/report/load";
import { placeChoices } from "@/lib/report/places";
import { serverSource } from "@/lib/report/source-server";
import {
  CHOICES,
  choicesOf,
  isPlaces,
  isReport,
  reportHint,
  reportName,
  type ReportParams,
} from "@/lib/report-request";
import { READERS } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.reports;
type Props = { params: Promise<{ report: string }>; searchParams: Promise<ReportParams> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { report } = await params;
  return { title: isReport(report) ? reportName(report, (await getBusiness()).kind) : W.title };
}

export default async function ReportPage({ params, searchParams }: Props) {
  const { supabase } = await requireRoles(READERS);
  const [{ report }, query] = await Promise.all([params, searchParams]);
  if (!isReport(report)) notFound();
  if ((isPlaces(report) || report === "grants") && (await partState(report)) === "off") notFound();
  const { account, of, yearEnd } = CHOICES[report];
  const [{ request, sheet, business }, accounts, hasYearEnd, places] = await Promise.all([
    loadReport(supabase, report, query),
    account === "own"
      ? loadAccounts(supabase)
      : account === "any"
        ? serverSource(supabase)
            .chart()
            .then((all) => all.map((a) => ({ id: a.id, name: W.ledgerOf(a.code, a.name) })))
        : [],
    yearEnd
      ? supabase
          .from("journal_entries")
          .select("id")
          .eq("kind", "year_end")
          .limit(1)
          .then((found) => rows(found).length > 0)
      : false,
    isPlaces(report) ? placeChoices(supabase, report) : [],
  ]);
  if (!sheet && request.place) notFound();
  const choices = choicesOf(request);
  return (
    <>
      <PageHeader
        title={reportName(report, business.kind)}
        back={{ href: "/reports", label: W.title }}
        description={reportHint(report, business.kind)}
      />
      <ReportChoices request={request} accounts={accounts} yearEnd={hasYearEnd} places={places} />
      {sheet ? (
        <ReportSheet
          sheet={sheet}
          heading={reportName(report, business.kind)}
          files={pageHref(`/reports/${report}/export`, choices)(1)}
          hrefFor={pageHref(`/reports/${report}`, choices)}
          page={pageFrom(query.page)}
          day={of === "day"}
        />
      ) : (
        <Card className="p-6">
          <p className="text-muted">{W.accountMissing}</p>
        </Card>
      )}
    </>
  );
}
