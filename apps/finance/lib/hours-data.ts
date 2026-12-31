import type { Period } from "@corex/product/report-table";
import { readPage } from "./read-page";
import type { FinanceDb } from "./supabase";

const FIELDS =
  "id, employee_id, worked_on, minutes, project_id, billable, note, state, answer, answered_name, answered_at, payslip_id, invoice_id, request, projects(name)" as const;

export type HoursFilter = {
  period?: Period;
  employee?: string;
  project?: string;
  state?: "waiting" | "approved" | "sent_back";
};

/** One page of hours, the newest day first. RLS shows staff only their own. */
export const loadHours = (db: FinanceDb, f: HoursFilter, page: number) =>
  readPage(page, (from, to) => {
    let query = db.from("hours").select(FIELDS, { count: "exact" });
    if (f.period) query = query.gte("worked_on", f.period.from).lte("worked_on", f.period.to);
    if (f.employee) query = query.eq("employee_id", f.employee);
    if (f.project) query = query.eq("project_id", f.project);
    if (f.state) query = query.eq("state", f.state);
    return query
      .order("worked_on", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to);
  });
export type HoursRow = Awaited<ReturnType<typeof loadHours>>["list"][number];
export { FIELDS as HOURS_FIELDS };
