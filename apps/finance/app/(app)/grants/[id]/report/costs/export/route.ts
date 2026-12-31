import { grantReport } from "@/lib/grant-report";
import { costsSheet } from "@/lib/grants";
import { reportFile } from "@/lib/report/load";

type Props = { params: Promise<{ id: string }> };

/** The same as on the screen, as a PDF or Excel file. */
export async function GET(request: Request, { params }: Props) {
  const query = Object.fromEntries(new URL(request.url).searchParams);
  const { supabase, grant, days } = await grantReport(params, query);
  const sheet = await costsSheet(supabase, grant, days);
  return reportFile(supabase, sheet, query.format, [days.from, days.to]);
}
