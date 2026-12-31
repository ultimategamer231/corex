import type { Metadata } from "next";
import { ReportHead } from "@/components/grants/report-head";
import { ReportSheet } from "@/components/report-view";
import { grantReport } from "@/lib/grant-report";
import { costsSheet } from "@/lib/grants";
import { pageFrom } from "@/lib/pages";
import { pageHref } from "@/lib/read-page";
import { words } from "@/words";

const W = words.grants;
export const metadata: Metadata = { title: W.donorReport };
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string; to?: string; page?: string }>;
};

/** Every cost behind the report, with the number that stands on its receipt (FIN-60). */
export default async function DonorCostsPage({ params, searchParams }: Props) {
  const query = await searchParams;
  const { supabase, grant, days, at } = await grantReport(params, query);
  return (
    <>
      <ReportHead grant={grant} days={days} here="/costs" />
      <ReportSheet
        sheet={await costsSheet(supabase, grant, days)}
        files={at("/costs/export")}
        hrefFor={pageHref(`/grants/${grant.id}/report/costs`, days)}
        page={pageFrom(query.page)}
      />
    </>
  );
}
