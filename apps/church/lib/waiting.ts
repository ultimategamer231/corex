// What waits for somebody: in the menu, and on their dashboard.
import { cache } from "react";
import { getBranches } from "./branches";
import { DAILY, peopleOn } from "./messages";
import { messageLists } from "./messages-data";
import { FOLLOWERS, MONEY, TREASURER } from "./roles";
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

/** People in follow-up, and how many of them are ready to join. For the office. */
export async function followedUp(): Promise<{ open: number; ready: number }> {
  const [{ supabase }, { current }] = await Promise.all([getSession(), getBranches()]);
  const count = async (stages: string[]) => {
    const query = supabase
      .rpc("contact_list", {}, { count: "exact", head: true })
      .in("stage", stages);
    const { count: found, error } = await (current ? query.eq("branch_id", current.id) : query);
    if (error) throw new Error(error.message);
    return found ?? 0;
  };
  const [open, ready] = await Promise.all([
    count(["new", "contacted", "visiting", "ready"]),
    count(["ready"]),
  ]);
  return { open, ready };
}

/** Calls and visits that are late: everybody's for the office, their own for a department head. */
export const lateContacts = cache(async (): Promise<number> => {
  const [{ supabase, member }, branches] = await Promise.all([getSession(), getBranches()]);
  if (!memberHas(member, FOLLOWERS)) return 0;
  const query = supabase.rpc("contact_list", {}, { count: "exact", head: true }).eq("late", true);
  const { count, error } = await (branches.current
    ? query.eq("branch_id", branches.current.id)
    : query);
  if (error) throw new Error(error.message);
  return count ?? 0;
});

/** Messages Corex prepared today that nobody sent yet. */
export async function preparedMessages(): Promise<number> {
  const lists = await messageLists();
  return DAILY.reduce((n, kind) => n + peopleOn(lists, kind), 0);
}

/** Certificates only a pastor can sign. */
export const toSign = cache(async (): Promise<number> => {
  const [{ supabase, member }, branches] = await Promise.all([getSession(), getBranches()]);
  if (!memberHas(member, ["admin", "pastor"])) return 0;
  const query = supabase
    .rpc("certificate_list", {}, { count: "exact", head: true })
    .eq("status", "waiting");
  const { count, error } = await (branches.current
    ? query.eq("branch_id", branches.current.id)
    : query);
  if (error) throw new Error(error.message);
  return count ?? 0;
});

/** The numbers beside the pages in the menu. */
export async function menuWaiting(): Promise<Waiting> {
  const [w, late, messages, certificates] = await Promise.all([
    moneyWaiting(),
    lateContacts(),
    preparedMessages(),
    toSign(),
  ]);
  return {
    "/giving": { count: w.payments + w.corrections, label: "waiting for you" },
    "/expenses": { count: w.toApprove + w.toPay, label: "waiting for you" },
    "/soul-winning": { count: late, label: "late" },
    "/messages": { count: messages, label: "to send" },
    "/certificates": { count: certificates, label: "to sign" },
  };
}
