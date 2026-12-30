import { todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { lastTwelveMonths, periodFrom } from "@corex/product/period";
import { reportResponse } from "@corex/product/report-export";
import { notFound } from "next/navigation";
import type { NextRequest } from "next/server";
import { contactStatements, loadContact } from "@/lib/contacts";
import { demoInstance } from "@/lib/demo";
import { getSettings, letterhead } from "@/lib/org";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

/** The statement of one customer as PDF or Excel, from the same table as the screen. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(MANAGER);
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
  const table = (all.find((s) => s.currency === query.currency) ?? all[0])?.table;
  if (!table) notFound();
  return reportResponse({
    table,
    params: query,
    org: await letterhead(),
    timezone: settings.timezone,
    demo: demoInstance() !== null,
  });
}
