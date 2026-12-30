import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { OLD_NAMES } from "@/lib/report-request";

/** Files of reports had this address before each report got its own. */
export function GET(request: NextRequest) {
  const query = new URLSearchParams(request.nextUrl.searchParams);
  const report = OLD_NAMES[query.get("report") ?? "summary"] ?? "months";
  query.delete("report");
  redirect(`/reports/${report}/export?${query.toString()}`);
}
