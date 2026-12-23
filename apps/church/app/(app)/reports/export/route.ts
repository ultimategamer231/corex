import { todayIso } from "@corex/product/format";
import { reportResponse } from "@corex/product/report-export";
import { notFound } from "next/navigation";
import type { NextRequest } from "next/server";
import { getBranches } from "@/lib/branches";
import { demoInstance } from "@/lib/demo";
import { getSettings, letterhead } from "@/lib/org";
import { reportAccess } from "@/lib/report-access";
import { buildReport, readReportRequest } from "@/lib/reports";

/** PDF or Excel from the same table as the screen, for the same people. */
export async function GET(request: NextRequest) {
  const access = await reportAccess();
  const [settings, branches] = await Promise.all([getSettings(), getBranches()]);
  const params = Object.fromEntries(request.nextUrl.searchParams);
  const today = todayIso(settings.timezone);
  const wanted = readReportRequest(params, access, today);
  // Another report than the one asked for would be a surprise in a file.
  if (!wanted || wanted.kind !== params.report) notFound();
  return reportResponse({
    table: await buildReport(wanted, { db: access.supabase, branches, today }),
    params: { format: params.format ?? "", ...wanted.period },
    org: await letterhead(),
    timezone: settings.timezone,
    demo: demoInstance() !== null,
  });
}
