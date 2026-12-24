// What waits for somebody: the numbers in the menu.
import { rows } from "@corex/product/queries";
import { cache } from "react";
import { currentRequest } from "./front-desk";
import { ADMIN, BILL_VIEW, CLINICIAN } from "./roles";
import { getSession, memberHas } from "./session";
import type { Waiting } from "./shell";

/** Refunds without an answer. */
export const refundsWaiting = cache(async (): Promise<number> => {
  const { supabase, member } = await getSession();
  if (!memberHas(member, BILL_VIEW)) return 0;
  const { count, error } = await supabase
    .from("refunds")
    .select("id", { count: "exact", head: true })
    .eq("status", "waiting");
  if (error) throw new Error(error.message);
  return count ?? 0;
});

/** Patients the front desk sent to this doctor, who has not answered yet. */
const patientsWaiting = cache(async (): Promise<number> => {
  const { supabase, member } = await getSession();
  if (!memberHas(member, CLINICIAN)) return 0;
  const entries = await supabase
    .from("queue_entries")
    .select("id, doctor_requests(id, doctor_id, answer, note, asked_at)")
    .neq("status", "done")
    .limit(300)
    .then(rows);
  return entries.filter((e) => {
    const { open } = currentRequest(e.doctor_requests);
    return open?.doctor_id === member.userId && open.answer === "waiting";
  }).length;
});

export async function menuWaiting(): Promise<Waiting> {
  const { member } = await getSession();
  const [refunds, patients] = await Promise.all([
    // The cashier cannot answer them, so only the Admin sees a number.
    memberHas(member, ADMIN) ? refundsWaiting() : 0,
    patientsWaiting(),
  ]);
  return {
    ...(refunds ? { "/refunds": { count: refunds, label: "waiting" } } : {}),
    ...(patients ? { "/my-patients": { count: patients, label: "waiting for your answer" } } : {}),
  };
}
