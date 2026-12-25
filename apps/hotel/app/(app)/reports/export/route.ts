import { reportResponse } from "@corex/product/report-export";
import { notFound } from "next/navigation";
import type { NextRequest } from "next/server";
import { must } from "@/lib/action";
import { demoInstance } from "@/lib/demo";
import { getFeatures } from "@/lib/feature-state";
import { getSettings, letterhead } from "@/lib/org";
import { buildReport, readReportRequest } from "@/lib/reports";
import { OFFICE } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { staffNames } from "@/lib/staff";
import { getToday } from "@/lib/today";

/** PDF or Excel from the same table as the screen, for the same people. */
export async function GET(request: NextRequest) {
  const { supabase } = await requireRoles(OFFICE);
  must(await supabase.rpc("catch_up"));
  const [{ on }, { timezone, baseCurrency }, today, nameOf, org] = await Promise.all([
    getFeatures(),
    getSettings(),
    getToday(),
    staffNames(supabase),
    letterhead(),
  ]);
  const params = Object.fromEntries(request.nextUrl.searchParams);
  const wanted = readReportRequest(params, on, today);
  // Another report than the one asked for would be a surprise in a file.
  if (wanted.kind !== params.report || (params.part ?? "") !== wanted.part) notFound();
  return reportResponse({
    table: await buildReport(wanted, {
      db: supabase,
      today,
      timezone,
      base: baseCurrency,
      nameOf,
    }),
    params: { format: params.format ?? "", ...wanted.period },
    org,
    timezone,
    demo: demoInstance() !== null,
  });
}
