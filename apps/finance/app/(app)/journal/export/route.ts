import { todayIso } from "@corex/product/format";
import type { NextRequest } from "next/server";
import { getBusiness, getShow } from "@/lib/business";
import { getSettings } from "@/lib/org";
import { journalFile } from "@/lib/report/journal-file";
import { reportFile } from "@/lib/report/load";
import { namedPeriod, realDay } from "@/lib/report/period";
import { READERS } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

/** The whole journal of some days in one Excel file, for whoever checks the books. */
export async function GET(request: NextRequest) {
  const { supabase } = await requireRoles(READERS);
  const [business, show, settings] = await Promise.all([getBusiness(), getShow(), getSettings()]);
  const query = Object.fromEntries(request.nextUrl.searchParams) as { from?: string; to?: string };
  const year = namedPeriod("this-year", todayIso(settings.timezone), business.year_first_month);
  const [a, b] = [realDay(query.from) ?? year.from, realDay(query.to) ?? year.to];
  const period = a <= b ? { from: a, to: b } : { from: b, to: a };
  const sheet = await journalFile(supabase, period, business.main_currency, show);
  return reportFile(supabase, sheet, "xlsx", [period.from, period.to]);
}
