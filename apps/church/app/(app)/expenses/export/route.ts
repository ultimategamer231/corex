import { todayIso } from "@corex/product/format";
import { reportResponse } from "@corex/product/report-export";
import type { NextRequest } from "next/server";
import { demoInstance } from "@/lib/demo";
import { monthExpenses } from "@/lib/expense-data";
import { moneyAccess } from "@/lib/giving-access";
import { getSettings, letterhead } from "@/lib/org";
import { expenseTable, monthFrom } from "@/lib/spending";

/** The expenses of a month for Excel, or as a PDF. */
export async function GET(request: NextRequest) {
  const { supabase } = await moneyAccess();
  const { timezone } = await getSettings();
  const today = todayIso(timezone);
  const month = monthFrom(request.nextUrl.searchParams.get("month") ?? undefined, today);
  return reportResponse({
    table: expenseTable(await monthExpenses(supabase, month, month === today.slice(0, 7)), month),
    params: { format: request.nextUrl.searchParams.get("format") === "pdf" ? "pdf" : "xlsx" },
    org: await letterhead(),
    timezone,
    demo: demoInstance() !== null,
  });
}
