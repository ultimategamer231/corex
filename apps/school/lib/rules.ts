import { getSettings } from "./org";
import type { Role } from "./roles";

/**
 * Rules a school switches on in its settings (docs/database.md). The database enforces
 * them (packages/db/school/migrations/0005_school_upgrade.sql); pages use them only to
 * show the right buttons and words.
 */
export type SchoolRules = {
  /** The Principal alone approves, sends back and reopens grades; approval publishes them. */
  principalApproves: boolean;
  /** Payments that are not cash wait for a check before they count. */
  paymentsWait: boolean;
  /** Who approves grades. */
  gradeApprovers: readonly Role[];
  /** Who changes fees, invoices and payments. */
  moneyEditors: readonly Role[];
};

export function schoolRules(config: Record<string, unknown>): SchoolRules {
  const principalApproves = config.principal_approves_grades === true;
  return {
    principalApproves,
    paymentsWait: config.payments_wait === true,
    gradeApprovers: principalApproves ? ["principal"] : ["super_admin", "registrar"],
    moneyEditors: config.finance_admin_only === true ? ["bursar"] : ["super_admin", "bursar"],
  };
}

export async function getRules(): Promise<SchoolRules> {
  return schoolRules((await getSettings()).config);
}
