import { rows } from "@corex/product/queries";
import { cache } from "react";
import { getFeatures } from "./feature-state";
import { BILL_VIEW, BILLING, FRONT_DESK } from "./roles";
import { getSession, memberHas } from "./session";
import type { ClinicDb } from "./supabase";

const COLUMNS =
  "id, starts_at, clinician_id, status, bookings!inner(id, number, full_name, phone, date_of_birth, created_at, services(name, online_name), deposits(status, created_at))";

/**
 * Online bookings nobody has checked yet: reception finds or registers the person before the
 * visit (CLN-10). Yesterday's stay on the list, because somebody may still come.
 */
export async function bookingsToCheck(db: ClinicDb, limit = 100) {
  const since = new Date(Date.now() - 86_400_000).toISOString();
  return rows(
    await db
      .from("appointments")
      .select(COLUMNS)
      .is("patient_id", null)
      .eq("status", "booked")
      .gte("starts_at", since)
      .order("starts_at")
      .order("id")
      .limit(limit),
  );
}

export const bookingsWaiting = cache(async (): Promise<number> => {
  const { supabase, member } = await getSession();
  if (!memberHas(member, FRONT_DESK)) return 0;
  const { count, error } = await supabase
    .from("appointments")
    .select("id", { count: "exact", head: true })
    .is("patient_id", null)
    .eq("status", "booked")
    .gte("starts_at", new Date(Date.now() - 86_400_000).toISOString());
  if (error) throw new Error(error.message);
  return count ?? 0;
});

/** Deposits the cashier has not looked for yet. */
export const depositsWaiting = cache(async (): Promise<number> => {
  const { supabase, member } = await getSession();
  if (!memberHas(member, BILL_VIEW)) return 0;
  const { count, error } = await supabase
    .from("deposits")
    .select("id", { count: "exact", head: true })
    .eq("status", "waiting");
  if (error) throw new Error(error.message);
  return count ?? 0;
});

/** The number in the cashier's menu; the Admin only looks. */
export const depositsToCheck = async () => {
  const { member } = await getSession();
  return memberHas(member, BILLING) ? depositsWaiting() : 0;
};

/** Reminders can go out by WhatsApp, by SMS or not at all. */
export async function remindersOn(): Promise<boolean> {
  const { on } = await getFeatures();
  return on.has("whatsapp_reminders") || on.has("sms_messages");
}
