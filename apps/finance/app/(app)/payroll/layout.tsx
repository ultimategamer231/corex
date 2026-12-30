import type * as React from "react";
import { requirePayroll } from "@/lib/payroll-access";

/** Payroll is for the office; whoever checks the books reads it (FIN-07, FIN-44). */
export default async function PayrollLayout({ children }: { children: React.ReactNode }) {
  await requirePayroll();
  return children;
}
