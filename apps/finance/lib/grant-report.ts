import { requirePartPage } from "./part-page";
import { loadGrant, reportDays } from "./grants";

type Asked = { from?: string; to?: string };

/** The grant and the days of a report page, or of the file made from it. */
export async function grantReport(params: Promise<{ id: string }>, asked: Asked) {
  const { supabase } = await requirePartPage("grants");
  const grant = await loadGrant(supabase, (await params).id);
  const days = await reportDays(grant, asked);
  return {
    supabase,
    grant,
    days,
    /** The address of a part of the report for the same days. */
    at: (path: string) => `/grants/${grant.id}/report${path}?from=${days.from}&to=${days.to}`,
  };
}
