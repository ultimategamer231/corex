// What waits for somebody: the numbers in the menu.
import { rows } from "@corex/product/queries";
import { cache } from "react";
import { bookingsWaiting, depositsToCheck } from "./bookings";
import { getFeatures } from "./feature-state";
import { currentRequest } from "./front-desk";
import { canServe, counters, pharmacyList } from "./pharmacy";
import { ADMIN, BILL_VIEW, CLINICIAN, LAB, PHARMACIST, RECEPTION } from "./roles";
import { getSession, memberHas } from "./session";
import type { Waiting } from "./shell";
import { wardsWaiting } from "./wards";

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
export const patientsWaiting = cache(async (): Promise<number> => {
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

/** Tests without a result for the Lab; results that were not read yet for a doctor. */
export const labWaiting = cache(async (): Promise<number> => {
  const { supabase, member } = await getSession();
  const list = memberHas(member, LAB) ? "todo" : memberHas(member, CLINICIAN) ? "new" : null;
  if (!list || !(await getFeatures()).on.has("lab_tests")) return 0;
  const found = await supabase.rpc("lab_list", { p_list: list, p_limit: 1 }).then(rows);
  return Number(found[0]?.total ?? 0);
});

/** Offers the patient has not answered: the front desk asks. */
export const plansWaiting = cache(async (): Promise<number> => {
  const { supabase, member } = await getSession();
  if (!memberHas(member, RECEPTION) || !(await getFeatures()).on.has("treatment_plans")) return 0;
  const { count, error } = await supabase
    .from("treatment_plans")
    .select("id", { count: "exact", head: true })
    .eq("status", "offered");
  if (error) throw new Error(error.message);
  return count ?? 0;
});

/** Patients at the counter the pharmacist can help now: new, or paid. */
export const pharmacyWaiting = cache(async (): Promise<number> => {
  const { supabase, member } = await getSession();
  if (!memberHas(member, PHARMACIST) || !(await getFeatures()).on.has("pharmacy")) return 0;
  return counters(await pharmacyList(supabase, "open")).filter(canServe).length;
});

export async function menuWaiting(): Promise<Waiting> {
  const { member } = await getSession();
  const [refunds, patients, tests, plans, bookings, deposits, beds, medicines] = await Promise.all([
    // The cashier cannot answer them, so only the Admin sees a number.
    memberHas(member, ADMIN) ? refundsWaiting() : 0,
    patientsWaiting(),
    labWaiting(),
    plansWaiting(),
    bookingsWaiting(),
    depositsToCheck(),
    wardsWaiting(),
    pharmacyWaiting(),
  ]);
  return {
    ...(refunds ? { "/refunds": { count: refunds, label: "waiting" } } : {}),
    ...(patients ? { "/my-patients": { count: patients, label: "waiting for your answer" } } : {}),
    ...(tests
      ? { "/lab": { count: tests, label: memberHas(member, LAB) ? "to do" : "new results" } }
      : {}),
    ...(plans ? { "/plans": { count: plans, label: "waiting for an answer" } } : {}),
    ...(bookings ? { "/appointments": { count: bookings, label: "booked online, to check" } } : {}),
    ...(beds ? { "/wards": { count: beds, label: "waiting for a bed" } } : {}),
    ...(medicines ? { "/pharmacy": { count: medicines, label: "to give out" } } : {}),
    ...(deposits ? { "/deposits": { count: deposits, label: "to check" } } : {}),
  };
}
