// What waits for somebody in money: in the menu, and on their dashboard.
import { cache } from "react";
import { getBranches } from "./branches";
import { MONEY, TREASURER } from "./roles";
import { getSession, memberHas } from "./session";
import type { Waiting } from "./shell";

const NOTHING = { payments: 0, corrections: 0, toApprove: 0, toPay: 0 };

/** Each number is null-free and only of this person's own work, in the branch they look at. */
export const moneyWaiting = cache(async (): Promise<typeof NOTHING> => {
  const [{ supabase, member }, branches] = await Promise.all([getSession(), getBranches()]);
  if (!memberHas(member, MONEY)) return NOTHING;
  const treasurer = memberHas(member, TREASURER);
  const approver = memberHas(member, ["admin", "pastor"]);
  const branch = branches.current?.id;
  const only = { count: "exact", head: true } as const;

  const payments = () => {
    const query = supabase.rpc("gift_list", { p_status: "waiting" }, only);
    return branch ? query.eq("branch_id", branch) : query;
  };
  const corrections = () => {
    const query = supabase
      .rpc("correction_list", {}, only)
      .eq("status", "waiting")
      .eq("mine", false);
    return branch ? query.eq("branch_id", branch) : query;
  };
  const expenses = (status: string) => {
    const query = supabase.rpc("expense_list", { p_open: true }, only).eq("status", status);
    return branch ? query.eq("branch_id", branch) : query;
  };
  const count = async (mine: boolean, query: () => PromiseLike<Counted>) => {
    if (!mine) return 0;
    const { count: found, error } = await query();
    if (error) throw new Error(error.message);
    return found ?? 0;
  };
  const [a, b, c, d] = await Promise.all([
    count(treasurer, payments),
    count(approver, corrections),
    count(approver, () => expenses("waiting").eq("mine", false)),
    count(treasurer, () => expenses("approved")),
  ]);
  return { payments: a, corrections: b, toApprove: c, toPay: d };
});

type Counted = { count: number | null; error: { message: string } | null };

/** The numbers beside Giving and Expenses in the menu. */
export async function menuWaiting(): Promise<Waiting> {
  const w = await moneyWaiting();
  return {
    "/giving": { count: w.payments + w.corrections, label: "waiting for you" },
    "/expenses": { count: w.toApprove + w.toPay, label: "waiting for you" },
  };
}
