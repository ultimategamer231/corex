import { csvResponse } from "@/lib/csv";
import { logEvent } from "@/lib/log";
import { AdminAuthError, requireAdmin } from "@/lib/session";
import { peopleCsv, peopleFiltersSchema } from "@/lib/tools";
import { allPeople } from "@/lib/tools-data";

/** The people of the current filter as CSV. The log says how many, and no names (ACC-09). */
export async function GET(request: Request) {
  let session;
  try {
    session = await requireAdmin();
  } catch (error) {
    if (error instanceof AdminAuthError) return new Response("Please sign in.", { status: 401 });
    throw error;
  }
  const filters = peopleFiltersSchema.parse(Object.fromEntries(new URL(request.url).searchParams));
  const rows = await allPeople(session.supabase, filters);
  await logEvent(session.service(), {
    area: "system",
    action: "csv_export",
    summary: `Exported ${rows.length} Corex Tools ${rows.length === 1 ? "account" : "accounts"} to CSV`,
    actorId: session.admin.userId,
    entityType: "tools_people",
    context: session.context,
  });
  const day = new Date().toISOString().slice(0, 10);
  return csvResponse(peopleCsv(rows), `corex-tools-accounts-${day}.csv`);
}
