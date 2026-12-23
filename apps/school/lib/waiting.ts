import "server-only";
import { rows } from "./queries";
import { getRules } from "./rules";
import { getSession, memberHas } from "./session";
import type { Waiting } from "./shell";

/**
 * What waits for this member, shown in the menu. Only a school that turned the rules on
 * has work that waits for one person, so the others skip the query.
 */
export async function getWaiting(): Promise<Waiting> {
  const [{ supabase, member }, rules] = await Promise.all([getSession(), getRules()]);
  const approves = rules.principalApproves && memberHas(member, rules.gradeApprovers);
  const checks = rules.paymentsWait && memberHas(member, rules.moneyEditors);
  if (!approves && !checks) return {};
  const work = await supabase.rpc("waiting_work").single().then(rows);
  return {
    ...(approves
      ? { "/grades": { count: work.grade_sheets, label: "grade sheets to approve" } }
      : {}),
    ...(checks ? { "/payments": { count: work.payments, label: "payments to check" } } : {}),
  };
}
