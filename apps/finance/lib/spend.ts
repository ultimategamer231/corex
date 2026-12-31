// Money out goes through one door: what is above the limit of the business waits until a second
// person agrees (FIN-52). Until then it is a request with the same id, and not in the books.
import type { Json } from "@corex/db/types/finance";
import { dbMessage } from "./action";
import { mustAt } from "./at-field";
import { OWNER_ONLY } from "./roles";
import { getSession, memberHas } from "./session";
import type { FinanceDb } from "./supabase";
import { FieldError } from "./typed";

export const waitingHref = (id: string) => `/transactions/waiting/${id}`;

/** The page to open after money out was saved: `booked`, or the request that waits. */
export function afterSpending(id: string, state: string, booked: string): string {
  return state === "booked" ? booked : `${waitingHref(id)}?done=asked`;
}

/**
 * `fields`: the detail of an error, and the field it stands beside. Money with another purpose needs
 * a reason of the Owner (FIN-59), which components/money/purpose-field.tsx asks for.
 */
export async function spend(
  db: FinanceDb,
  id: string,
  p: { [key: string]: Json | undefined },
  fields: Record<string, string> = {},
): Promise<string> {
  const { purpose_reason, ...rest } = p;
  const result = await db.rpc("spend", {
    p_id: id,
    p: purpose_reason ? { ...rest, purpose_reason } : rest,
  });
  if (result.error?.details === "purpose") {
    const { member } = await getSession();
    throw new FieldError(
      memberHas(member, OWNER_ONLY) ? "purpose_reason" : "purpose",
      dbMessage(result.error),
    );
  }
  return mustAt(result, fields) ?? "booked";
}
