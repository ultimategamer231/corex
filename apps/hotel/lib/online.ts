// The guest's side of the booking page. Guests never sign in: the phone keeps a random secret
// in a cookie that scripts cannot read, and the database stores only its hash (HOT-18). This
// file runs with the service key, so it calls the database's online_* functions and nothing
// else; they answer with free room types and prices, and with this phone's own bookings
// (HOT-11).
import { newSecret, secretHash } from "@corex/product/device-secret";
import { dbMessage } from "@corex/product/errors";
import { limitKey, phoneCookie } from "@corex/product/phone-cookie";
import { getAccess } from "@corex/product/subscription";
import { connection } from "next/server";
import { cache } from "react";
import { getAdminSupabase } from "./supabase";

const cookie = phoneCookie("corex_stay");

export type Welcome = {
  org_name: string;
  phone: string | null;
  address: string | null;
  timezone: string;
  currency: string;
  open: boolean;
  /** The hotel's own day, and the last day somebody can arrive. */
  today: string;
  last_day: string;
  /** The longest stay. */
  nights: number;
  sleeps: number | null;
  check_in_from: string;
  check_out_until: string;
  free_cancel_days: number;
  hold_hours: number;
  note: string | null;
  /** Where the deposit goes, or null when none is asked for. */
  pay_to: string | null;
};
export type OnlineRoom = {
  id: string;
  name: string;
  detail: string | null;
  sleeps: number;
  total_minor: number;
  deposit_minor: number;
  deposit_lrd: number | null;
  /** Only when three or fewer are left. */
  left: number | null;
};
export type MyBooking = {
  id: string;
  number: string;
  name: string;
  types: string;
  rooms: number;
  from: string;
  until: string;
  day_use: boolean;
  status: string;
  total_minor: number;
  currency: string;
  paid_minor: number;
  to_check_minor: number;
  to_pay_minor: number;
  back_minor: number;
  deposit_minor: number;
  deposit_lrd: number | null;
  hold_until: string | null;
  /** Where the deposit goes, while the booking waits for it. */
  pay_to: string | null;
  not_found: boolean;
  free_until: string;
  free_now: boolean;
};

type Answer = { data: unknown; error: { message: string; code?: string } | null };

function answer<T>({ data, error }: Answer): T {
  if (error) throw new Error(error.message);
  return data as T;
}

/** The hotel as guests see it, and what can be booked. */
export const getWelcome = cache(async (): Promise<Welcome> => {
  await connection();
  const row = answer<Welcome | null>(await getAdminSupabase().rpc("online_welcome"));
  if (!row) throw new Error("This hotel has no settings row; run provisioning.");
  // Nothing new can be booked once the hotel's subscription has ended.
  return { ...row, open: row.open && (await getAccess()).mode === "open" };
});

/** Free room types for these days, or the sentence that says why there are none to show. */
export async function getRooms(stay: {
  from: string;
  until: string;
  adults: number;
  children: number;
}): Promise<OnlineRoom[] | { message: string }> {
  await connection();
  const result = await send((db) =>
    db.rpc("online_rooms", {
      p_from: stay.from,
      p_until: stay.until,
      p_adults: stay.adults,
      p_children: stay.children,
    }),
  );
  return "message" in result ? result : (result.value as OnlineRoom[]);
}

/** The bookings of this phone. */
export const getMine = cache(async (): Promise<MyBooking[]> => {
  const device = await cookie.hash();
  if (!device) return [];
  return answer<MyBooking[]>(await getAdminSupabase().rpc("online_mine", { p_device: device }));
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

/** What the database knows a link by. */
export const linkHash = secretHash;

/** True while a link can still be used. Looking does not use it up. */
export async function linkWorks(code: string): Promise<boolean> {
  await connection();
  return answer<boolean>(await getAdminSupabase().rpc("online_link", { p_link: linkHash(code) }));
}

/**
 * True while this internet address stays within its number of tries. Many phones share one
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

/** Calls one of the online_* functions; its own rule messages reach the guest. */
export async function send(
  call: (db: ReturnType<typeof getAdminSupabase>) => PromiseLike<Answer>,
): Promise<{ message: string } | { value: unknown }> {
  const { data, error } = await call(getAdminSupabase());
  if (!error) return { value: data };
  // Our own rules use this code; anything else is a fault, not an answer.
  return {
    message: error.code === "P0001" ? dbMessage(error) : "That did not work. Please try again.",
  };
}
