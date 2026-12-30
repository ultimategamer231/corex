import { notFound } from "next/navigation";
import type { NextRequest } from "next/server";
import { requireAccount } from "@/lib/bank/data";
import { countReport } from "@/lib/bank/reports";
import { READERS } from "@/lib/roles";
import { getShow } from "@/lib/business";
import { reportFile } from "@/lib/report/load";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; count: string }> },
) {
  const { id, count } = await params;
  const { supabase, account } = await requireAccount(id, "cash", READERS);
  const report = await countReport(supabase, account, count, await getShow());
  if (!report) notFound();
  return reportFile(
    supabase,
    report.sheet,
    request.nextUrl.searchParams.get("format") ?? undefined,
    [report.day],
  );
}
