import { notFound } from "next/navigation";
import type { NextRequest } from "next/server";
import { getBusiness, getShow } from "@/lib/business";
import { monthFrom } from "@/lib/closing";
import { keptReport } from "@/lib/closing-report";
import { reportFile } from "@/lib/report/load";
import { READERS } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ month: string; report: string }> },
) {
  const { supabase } = await requireRoles(READERS);
  const { month: asked, report: id } = await params;
  const month = monthFrom(asked);
  const report = month
    ? await keptReport(supabase, month, id, await getShow(), (await getBusiness()).kind)
    : null;
  if (!report) notFound();
  return reportFile(
    supabase,
    report.sheet,
    request.nextUrl.searchParams.get("format") ?? undefined,
    [report.day],
  );
}
