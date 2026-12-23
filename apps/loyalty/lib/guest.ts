// The guest's side. Guests never sign in: the phone keeps a random secret in a cookie that
// scripts cannot read, and the database stores only its hash (LOY-08). These functions run
// with the service role, so this file calls the database's guest_* functions and nothing
// else; every one of them takes the hash and answers for that one guest.
import { createHash, createHmac, randomBytes } from "node:crypto";
import type { Currency } from "@corex/core/money";
import { cookies, headers } from "next/headers";
import { connection } from "next/server";
import { cache } from "react";
import type { Snapshot, Step } from "./card";
import type { MenuItem } from "./menu";
import { type Options, readOptions } from "./options";
import { getAdminSupabase } from "./supabase";

const COOKIE = "corex_guest";
/** The longest a browser keeps a cookie; renewed while the card is in use. */
const COOKIE_DAYS = 400;

export type Welcome = {
  orgName: string;
  currency: Currency;
  timezone: string;
  options: Options;
  /** Name of the table whose QR code was scanned. */
  place: string | null;
  /** First name of the guest who sent the invitation. */
  friend: string | null;
  cardSize: number;
  steps: Step[];
  birthdayItem: string | null;
  referralItem: string | null;
};

export function newSecret(): string {
  return randomBytes(32).toString("base64url");
}

export function secretHash(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

/** Reads per request, so the instance's environment is never fixed at build time. */
function database() {
  return getAdminSupabase();
}

function answer<T>(result: { data: unknown; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data as T;
}

type WelcomeRow = {
  org_name: string | null;
  currency: Currency;
  timezone: string;
  config: unknown;
  table: string | null;
  friend: string | null;
  card_size: number | null;
  steps: Step[];
  birthday_item: string | null;
  referral_item: string | null;
};

/** The business as its guests see it, with the scanned table or the friend who invited. */
export const getWelcome = cache(async (place?: string, friend?: string): Promise<Welcome> => {
  await connection();
  const row = answer<WelcomeRow>(
    await database().rpc("guest_welcome", {
      p_table_code: place ?? "",
      p_friend_code: friend ?? "",
    }),
  );
  if (!row.org_name) throw new Error("This business has no settings row; run provisioning.");
  return {
    orgName: row.org_name,
    currency: row.currency,
    timezone: row.timezone,
    options: readOptions(row.config),
    place: row.table,
    friend: row.friend,
    cardSize: row.card_size ?? 10,
    steps: row.steps,
    birthdayItem: row.birthday_item,
    referralItem: row.referral_item,
  };
});

/** What the business sells, for its guests; sold out items included. */
export const getGuestMenu = cache(async (): Promise<MenuItem[]> => {
  await connection();
  return answer<MenuItem[]>(await database().rpc("guest_menu"));
});

/** Counts one live AI answer; false when the month's are used up. */
export async function countLiveAnswer(limit: number): Promise<boolean> {
  return answer<boolean>(await database().rpc("assistant_allowed", { p_limit: limit }));
}

/** The hash of this phone's secret, or null when it has none. */
export async function deviceHash(): Promise<string | null> {
  const secret = (await cookies()).get(COOKIE)?.value;
  return secret ? secretHash(secret) : null;
}

/** This phone's guest, or null. `version` changes when the card does. */
export const getGuest = cache(async (): Promise<(Snapshot & { version: string }) | null> => {
  const hash = await deviceHash();
  if (!hash) return null;
  return answer<(Snapshot & { version: string }) | null>(
    await database().rpc("guest_state", { p_token_hash: hash }),
  );
});

/** Keeps the secret on this phone. Only in server actions and route handlers. */
export async function rememberDevice(secret: string): Promise<void> {
  (await cookies()).set(COOKIE, secret, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: COOKIE_DAYS * 86_400,
  });
}

export async function forgetDevice(): Promise<void> {
  const hash = await deviceHash();
  if (hash) answer(await database().rpc("guest_forget_device", { p_token_hash: hash }));
  (await cookies()).delete(COOKIE);
}

/** Changes when the card does; also renews the cookie of a card that is in use. */
export async function cardVersion(): Promise<string | null> {
  const secret = (await cookies()).get(COOKIE)?.value;
  if (!secret) return null;
  const version = answer<string | null>(
    await database().rpc("guest_version", { p_token_hash: secretHash(secret) }),
  );
  if (version) await rememberDevice(secret);
  return version;
}

/**
 * True while this internet address stays within `limit` per quarter of an hour. Everyone on
 * a restaurant's Wi-Fi shares one address, so limits are generous; they stop programs, not
 * people. Only a keyed hash of the address is stored. `who` counts one guest instead.
 */
export async function withinLimit(what: string, limit: number, who?: string): Promise<boolean> {
  const forwarded = (await headers()).get("x-forwarded-for");
  const ip = who ?? (forwarded?.split(",")[0]?.trim() || "unknown");
  const key = createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "")
    .update(`${what}:${ip}`)
    .digest("hex");
  const { data, error } = await database().rpc("guest_limit_hit", {
    p_key: key,
    p_limit: limit,
    p_window_seconds: 900,
  });
  return !error && data === true;
}

export const guestDatabase = database;
