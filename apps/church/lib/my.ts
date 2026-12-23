// The member's own page (docs/church-plan.md, C8). Members never sign in: the phone keeps a
// random secret in a cookie that scripts cannot read, and the database only its hash. These
// functions run with the service role, so this file calls the database's member_* functions
// and nothing else; every one of them takes the hash and answers for that one member.
import type { Currency } from "@corex/core/money";
import { limitKey, phoneCookie } from "@corex/product/phone-cookie";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { demoInstance } from "./demo";
import { MEMBER_COOKIE } from "./member-paths";
import type { MyGiving, MyHome } from "./my-page";
import { readOptions } from "./options";
import { getAdminSupabase } from "./supabase";

const cookie = phoneCookie(MEMBER_COOKIE);
export const { hash: phoneHash, remember: rememberPhone, forget: forgetPhone } = cookie;

/** Reads per request, so the instance's environment is never fixed at build time. */
export const memberDatabase = () => getAdminSupabase();

function answer<T>(result: { data: unknown; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data as T;
}

type ChurchRow = {
  org_name: string | null;
  timezone: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  letterhead: string | null;
  config: unknown;
  currencies: Currency[];
};

/** The church as its members see it. */
export const getChurch = cache(async () => {
  await connection();
  const row = answer<ChurchRow | null>(await memberDatabase().rpc("church_welcome"));
  if (!row?.org_name) throw new Error("This church has no settings row; run provisioning.");
  return {
    orgName: row.org_name,
    timezone: row.timezone,
    phone: row.phone,
    currencies: row.currencies,
    options: readOptions(row.config),
    letterhead: {
      orgName: row.org_name,
      address: row.address,
      phone: row.phone,
      email: row.email,
      letterheadText: row.letterhead,
    },
  };
});

/** The member this phone belongs to, or null. */
export const getMe = cache(async (): Promise<MyHome | null> => {
  const hash = await phoneHash();
  if (!hash) return null;
  const me = answer<MyHome | null>(await memberDatabase().rpc("member_home", { p_hash: hash }));
  // In the demo the other phones belong to other visitors.
  return me && demoInstance()
    ? { ...me, phones: me.phones.filter((p) => p.id === me.phone_id) }
    : me;
});

/** For every page after the first: a phone that opens nothing goes to /my, which explains. */
export async function requireMe(): Promise<MyHome> {
  return (await getMe()) ?? redirect("/my");
}

/** Null while the treasurer has not opened giving on this phone (CHU-16). */
export async function getMyGiving(year: string): Promise<MyGiving | null> {
  const hash = await phoneHash();
  if (!hash) return null;
  return answer<MyGiving | null>(
    await memberDatabase().rpc("member_giving", {
      p_hash: hash,
      p_from: `${year}-01-01`,
      p_until: `${year}-12-31`,
    }),
  );
}

/**
 * True while this phone, or else this internet address, stays within `limit` per quarter of
 * an hour. A whole church can share one address, so limits stop programs, not people.
 */
export async function withinLimit(what: string, limit: number, who?: string): Promise<boolean> {
  const { data, error } = await memberDatabase().rpc("public_limit_hit", {
    p_key: await limitKey(what, who),
    p_limit: limit,
    p_window_seconds: 900,
  });
  return !error && data === true;
}
