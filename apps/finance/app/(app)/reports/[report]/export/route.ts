import { notFound } from "next/navigation";
import type { NextRequest } from "next/server";
import { loadReport, reportFile } from "@/lib/report/load";
import { isReport } from "@/lib/report-request";
import { READERS } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

/**
 * The PDF or Excel file of a report, from the same choices and the same figures as the screen
 * (FIN-08). For the office only (FIN-07).
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ report: string }> },
) {
  const { supabase } = await requireRoles(READERS);
  const { report } = await params;
  if (!isReport(report)) notFound();
  const query = Object.fromEntries(request.nextUrl.searchParams);
  const { sheet, request: asked } = await loadReport(supabase, report, query);
  if (!sheet) notFound();
  return reportFile(supabase, sheet, query.format, [asked.period.from, asked.period.to]);
}
