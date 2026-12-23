import { rows } from "@corex/product/queries";
import { redirect } from "next/navigation";
import { cache } from "react";
import { COUNTERS, MONEY, TREASURER } from "./roles";
import { memberHas, requireRoles } from "./session";

/** What the signed-in person may do with money; everybody else is sent away. */
export const givingAccess = cache(async () => {
  const session = await requireRoles(COUNTERS);
  const treasurer = memberHas(session.member, TREASURER);
  const totals = memberHas(session.member, MONEY);
  // Who opened the names to the pastors last, or closed them again (CHU-14).
  const names = totals
    ? (rows(await session.supabase.rpc("giving_names_state")).at(0) ?? null)
    : null;
  return {
    ...session,
    treasurer,
    /** Sees how much was given. */
    totals,
    names,
    /** Sees who gave it. */
    givers: treasurer || (totals && Boolean(names?.opened)),
    /** Approves corrections. */
    approver: memberHas(session.member, ["admin", "pastor"]),
  };
});

/** The same, for pages about totals: the secretary has none of them. */
export async function moneyAccess() {
  const access = await givingAccess();
  if (!access.totals) redirect("/");
  return access;
}
