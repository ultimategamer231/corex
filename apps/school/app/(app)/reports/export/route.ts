import { todayIso } from "@corex/product/format";
import { reportResponse } from "@corex/product/report-export";
import { notFound } from "next/navigation";
import type { NextRequest } from "next/server";
import { requireEdition } from "@/lib/edition";
import { schoolEnv } from "@/lib/env";
import { getSettings, letterhead } from "@/lib/org";
import { buildReport, readReportRequest, REPORTS } from "@/lib/reports";
import { OFFICE } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

/** PDF or Excel export of a report, built from the same filters and table as the screen. */
export async function GET(request: NextRequest) {
  const { supabase, member } = await requireRoles(OFFICE);
  requireEdition("highschool");
  const { timezone } = await getSettings();
  const params = Object.fromEntries(request.nextUrl.searchParams);
  const today = todayIso(timezone);
  const report = await readReportRequest(supabase, member.roles, params, today);
  // Another report than the one asked for would be a wrong file, not a helpful one.
  if (!report || report.kind !== (params.report ?? report.kind)) notFound();
  return reportResponse({
    table: await buildReport(supabase, report),
    params: {
      format: params.format ?? "pdf",
      ...(REPORTS[report.kind].dates ? report.period : { to: today }),
    },
    org: await letterhead(),
    timezone,
    demo: schoolEnv().demo,
  });
}
