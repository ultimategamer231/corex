// The patient's side of online booking. Patients never sign in: the phone keeps a random secret
// in a cookie that scripts cannot read, and the database stores only its hash. This file runs
// with the service role, so it calls the database's online_* functions and nothing else; they
// answer the same for known and unknown people (CLN-11) and only for this phone's own bookings.
import { getAccess } from "@corex/product/subscription";
import { newSecret, secretHash } from "@corex/product/device-secret";
import { dbMessage } from "@corex/product/errors";
import { limitKey, phoneCookie } from "@corex/product/phone-cookie";
import { connection } from "next/server";
import { cache } from "react";
import { getAdminSupabase } from "./supabase";

const cookie = phoneCookie("corex_booking");

export type OnlineService = {
  id: string;
  name: string;
  hint: string | null;
  price_minor: number;
  currency: string;
};
export type OnlineWelcome = {
  org_name: string;
  phone: string | null;
  address: string | null;
  timezone: string;
  open: boolean;
  days: number;
  bring_note: string | null;
  deposit: { amount_minor: number; currency: string; pay_to: string } | null;
  services: OnlineService[];
  doctors: { id: string; name: string }[];
};
export type OnlineTimes = { days: string[]; times: { at: string; free: boolean }[] };
export type OnlineBooking = {
  id: string;
  number: number;
  name: string;
  service_id: string;
  service: string;
  starts_at: string;
  status: string;
  can_change: boolean;
  doctor: string | null;
  deposit: {
    amount_minor: number;
    currency: string;
    reference: string;
    status: "waiting" | "confirmed" | "not_found";
    returned: boolean;
  } | null;
};

function answer<T>(result: { data: unknown; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data as T;
}

/** The center as patients see it, and what can be booked. */
export const getWelcome = cache(async (): Promise<OnlineWelcome> => {
  await connection();
  const row = answer<OnlineWelcome | null>(await getAdminSupabase().rpc("online_welcome"));
  if (!row) throw new Error("This center has no settings row; run provisioning.");
  // Nothing new can be booked once the center's subscription has ended.
  return { ...row, open: row.open && (await getAccess()).mode === "open" };
});

/** The days with a free time, and every time of `day`. */
export async function getTimes(doctor: string | null, day: string | null): Promise<OnlineTimes> {
  await connection();
  return answer<OnlineTimes>(
    await getAdminSupabase().rpc("online_times", {
      // The database takes null for "any doctor" and "no day yet"; the types do not know that.
      p_doctor: doctor as string,
      p_day: day as string,
    }),
  );
}

/** The bookings made on this phone. */
export const getMine = cache(async (): Promise<OnlineBooking[]> => {
  const device = await cookie.hash();
  if (!device) return [];
  return answer<OnlineBooking[]>(await getAdminSupabase().rpc("online_mine", { p_device: device }));
});

/** The hash of this phone's secret; makes and keeps a new secret when it has none. */
export async function ownDevice(): Promise<string> {
  const known = await cookie.hash();
  if (known) return known;
  const secret = newSecret();
  await cookie.remember(secret);
  return secretHash(secret);
}

export const knownDevice = cookie.hash;
export const forgetDevice = cookie.forget;

/**
 * True while this internet address stays within its number of bookings. Many phones share one
 * address on a mobile network, so the limits are generous: they stop programs, not families.
 */
export async function mayBook(): Promise<boolean> {
  const db = getAdminSupabase();
  for (const [what, limit, seconds] of [
    ["book-hour", 20, 3_600],
    ["book-day", 60, 86_400],
  ] as const) {
    const { data, error } = await db.rpc("online_within_limit", {
      p_key: await limitKey(what),
      p_limit: limit,
      p_window_seconds: seconds,
    });
    if (error || data !== true) return false;
  }
  return true;
}

/** Calls one of the online_* functions; its own rule messages reach the patient. */
export async function send(
  call: (db: ReturnType<typeof getAdminSupabase>) => PromiseLike<{
    data: unknown;
    error: { message: string; code?: string } | null;
  }>,
): Promise<{ message: string } | { value: unknown }> {
  const { data, error } = await call(getAdminSupabase());
  if (!error) return { value: data };
  // Our own rules use these codes; anything else is a fault, not an answer.
  const rule = ["23514", "23P01", "P0002"].includes(error.code ?? "");
  return { message: rule ? dbMessage(error) : "That did not work. Please try again." };
}
