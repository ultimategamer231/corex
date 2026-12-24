import { todayIso } from "@corex/product/format";
import { reportResponse } from "@corex/product/report-export";
import type { NextRequest } from "next/server";
import { demoInstance } from "@/lib/demo";
import { readOptions } from "@/lib/options";
import { getSettings, letterhead } from "@/lib/org";
import { buildReport, readReportRequest } from "@/lib/reports";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

/** PDF or Excel from the same table as the screen. Waiters cannot export (LOY-11). */
export async function GET(request: NextRequest) {
  const { supabase } = await requireRoles(MANAGER);
  const settings = await getSettings();
  const params = Object.fromEntries(request.nextUrl.searchParams);
  const today = todayIso(settings.timezone);
  const table = await buildReport(readReportRequest(params, today), {
    db: supabase,
    currency: settings.baseCurrency,
    words: readOptions(settings.config).words,
    today,
  });
  return reportResponse({
    table,
    params,
    org: await letterhead(),
    timezone: settings.timezone,
    demo: demoInstance() !== null,
  });
}
