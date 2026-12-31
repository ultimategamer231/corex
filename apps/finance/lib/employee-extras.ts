import { rows } from "@corex/product/queries";
import type { EmployeeExtras } from "@/app/(app)/payroll/employee-fields";
import { loadLabels } from "./labels";
import { partState } from "./parts";
import type { FinanceDb } from "./supabase";

/** What branches and hours add to the page of an employee. Who signs in is the Owner's to say. */
export async function employeeExtras(
  db: FinanceDb,
  roles: readonly string[],
  employee?: {
    id: string;
    branch_id: string | null;
    project_id: string | null;
    user_id: string | null;
  },
): Promise<EmployeeExtras> {
  const [labels, hours] = await Promise.all([
    loadLabels(db, [employee?.branch_id ?? null, employee?.project_id ?? null], { costs: true }),
    partState("hours"),
  ]);
  if (hours !== "on" || !roles.includes("owner"))
    return { ...labels, hours: hours === "on", people: null };
  const [people, taken] = await Promise.all([
    db
      .from("memberships")
      .select("user_id, display_name")
      .eq("status", "active")
      .neq("role", "auditor")
      .order("display_name")
      .order("user_id")
      .limit(1000)
      .then(rows),
    db.from("employees").select("id, user_id").not("user_id", "is", null).limit(1000).then(rows),
  ]);
  // Somebody belongs to one employee.
  const gone = new Set(taken.filter((t) => t.id !== employee?.id).map((t) => t.user_id));
  return {
    ...labels,
    hours: true,
    people: [...new Map(people.map((p) => [p.user_id, p.display_name]))]
      .filter(([id]) => !gone.has(id))
      .map(([id, name]) => ({ id, name })),
  };
}
