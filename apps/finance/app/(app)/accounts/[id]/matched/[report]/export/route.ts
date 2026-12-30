import { notFound } from "next/navigation";
import type { NextRequest } from "next/server";
import { requireAccount } from "@/lib/bank/data";
import { matchingReport } from "@/lib/bank/reports";
import { READERS } from "@/lib/roles";
import { getShow } from "@/lib/business";
import { reportFile } from "@/lib/report/load";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; report: string }> },
) {
  const { id, report: reportId } = await params;
  const { supabase } = await requireAccount(id, "bank", READERS);
  const report = await matchingReport(supabase, id, reportId, await getShow());
  if (!report) notFound();
  return reportFile(
    supabase,
    report.sheet,
    request.nextUrl.searchParams.get("format") ?? undefined,
    [report.day],
  );
}
