import { todayIso } from "@corex/product/format";
import { reportResponse } from "@corex/product/report-export";
import { notFound } from "next/navigation";
import type { NextRequest } from "next/server";
import { demoInstance } from "@/lib/demo";
import { getSettings, letterhead } from "@/lib/org";
import { buildReport, readReportRequest } from "@/lib/report-request";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

/**
 * PDF or Excel export of a report, built from the same filters and table as the
 * screen (FIN-08). Staff cannot export (FIN-07): the route is for managers only.
 */
export async function GET(request: NextRequest) {
  const { supabase } = await requireRoles(MANAGER);
  const settings = await getSettings();
  const params = Object.fromEntries(request.nextUrl.searchParams);
  const table = await buildReport(
    supabase,
    readReportRequest(params, todayIso(settings.timezone)),
    settings.baseCurrency,
  );
  if (!table) notFound();
  return reportResponse({
    table,
    params,
    org: await letterhead(),
    timezone: settings.timezone,
    demo: demoInstance() !== null,
  });
}
