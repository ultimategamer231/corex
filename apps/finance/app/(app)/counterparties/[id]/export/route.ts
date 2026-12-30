import { todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { lastTwelveMonths, periodFrom } from "@corex/product/period";
import { notFound } from "next/navigation";
import type { NextRequest } from "next/server";
import { contactStatements, loadContact } from "@/lib/contacts";
import { getSettings } from "@/lib/org";
import { reportFile } from "@/lib/report/load";
import { READERS } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

/** The statement of one customer or supplier as PDF or Excel, with the figures of the screen. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(READERS);
  const [{ id }, settings] = await Promise.all([params, getSettings()]);
  const contact = isUuid(id) ? await loadContact(supabase, id) : null;
  if (!contact) notFound();
  const query = Object.fromEntries(request.nextUrl.searchParams);
  const period = periodFrom(query, lastTwelveMonths(todayIso(settings.timezone)));
  const all = await contactStatements(
    supabase,
    contact,
    query.side === "supplier" ? "supplier" : "customer",
    period,
  );
  const sheet = (all.find((s) => s.currency === query.currency) ?? all[0])?.sheet;
  if (!sheet) notFound();
  return reportFile(supabase, sheet, query.format, [period.from, period.to]);
}
