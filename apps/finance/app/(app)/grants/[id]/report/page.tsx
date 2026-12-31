import type { Metadata } from "next";
import { ReportHead } from "@/components/grants/report-head";
import { ReportSheet } from "@/components/report-view";
import { grantReport } from "@/lib/grant-report";
import { donorSheet } from "@/lib/grants";
import { pageFrom } from "@/lib/pages";
import { pageHref } from "@/lib/read-page";
import { words } from "@/words";

const W = words.grants;
export const metadata: Metadata = { title: W.donorReport };
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string; to?: string; page?: string }>;
};

/** Budget, spent and left for each line, in the currency of the donor (FIN-60). */
export default async function DonorReportPage({ params, searchParams }: Props) {
  const query = await searchParams;
  const { supabase, grant, days, at } = await grantReport(params, query);
  return (
    <>
      <ReportHead grant={grant} days={days} here="" />
      <ReportSheet
        sheet={await donorSheet(supabase, grant, days)}
        files={at("/export")}
        hrefFor={pageHref(`/grants/${grant.id}/report`, days)}
        page={pageFrom(query.page)}
      />
    </>
  );
}
