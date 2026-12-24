import { todayIso } from "@corex/product/format";
import { reportResponse } from "@corex/product/report-export";
import { notFound } from "next/navigation";
import type { NextRequest } from "next/server";
import { demoInstance } from "@/lib/demo";
import { getFeatures } from "@/lib/feature-state";
import { getSettings, letterhead } from "@/lib/org";
import { buildReport, readReportRequest } from "@/lib/report-request";
import { reportsFor } from "@/lib/reports";
import { REPORTS } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

/** PDF or Excel export of a report, built from the same filters and table as the screen. */
export async function GET(request: NextRequest) {
  const { supabase, member } = await requireRoles(REPORTS);
  const [settings, { on }] = await Promise.all([getSettings(), getFeatures()]);
  const params = Object.fromEntries(request.nextUrl.searchParams);
  const wanted = readReportRequest(
    params,
    todayIso(settings.timezone),
    reportsFor(member.roles, on),
  );
  // Another report than the one asked for would be a file with the wrong name.
  if (!wanted || (params.report && params.report !== wanted.kind)) notFound();
  const table = await buildReport(supabase, wanted, settings.timezone);
  return reportResponse({
    table,
    params,
    org: await letterhead(),
    timezone: settings.timezone,
    demo: demoInstance() !== null,
  });
}
