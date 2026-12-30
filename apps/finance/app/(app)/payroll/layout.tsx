import type * as React from "react";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

/** Payroll is for the Owner and Accountant only (FIN-07). */
export default async function PayrollLayout({ children }: { children: React.ReactNode }) {
  await requireRoles(MANAGER);
  return children;
}
