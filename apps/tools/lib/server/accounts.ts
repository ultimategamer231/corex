// The free accounts (docs/tools-plan.md, ACC-01 to ACC-09). This is the only file of the app
// that talks to the database, and it calls the tools_* functions and nothing else (ACC-02).
// The database keeps no secret that can be used: codes, addresses that ask for a code and
// phones are stored as hashes made with a key that only the server has.
import { createHmac, randomInt } from "node:crypto";
import type { Database } from "@corex/db/types/admin";
import { newSecret, secretHash } from "@corex/product/device-secret";
import { createClient } from "@supabase/supabase-js";
import { sendCode } from "./mail";

type Settings = { url: string; key: string; schema: string };

/** Read per request. Without them there are no accounts; nothing is guessed. */
function settings(env: Record<string, string | undefined> = process.env): Settings | null {
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || key.length < 32) return null;
  return { url, key, schema: env.NEXT_PUBLIC_DB_SCHEMA?.trim() || "corex_web" };
}

/** The accounts cannot be reached. The page says so; the tools and downloads go on. */
export class AccountsOff extends Error {}

function needed(): Settings {
  const found = settings();
  if (!found) throw new AccountsOff("The accounts are not set up");
  return found;
}

function database() {
  const { url, key, schema } = needed();
  // The types are made from the migrations under the name "admin"; the schema has its own.
  return createClient<Database, "admin">(url, key, {
    db: { schema: schema as "admin" },
    auth: { autoRefreshToken: false, persistSession: false },
    global: {
      fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(10_000) }),
    },
  });
}

function answer<T>(result: { data: unknown; error: { message: string } | null }): T {
  if (result.error) throw new AccountsOff(result.error.message);
  return result.data as T;
}

/** A hash that cannot be made, or tried out, without the server's key. */
function keyed(what: "address" | "code" | "visitor", value: string): string {
  return createHmac("sha256", needed().key).update(`corex-tools:${what}:${value}`).digest("hex");
}

export type Tool = "qr" | "invoices" | "cv" | "pdf";

export type Person = {
  email: string;
  name: string;
  news: boolean;
  newsAt: string;
  firstTool: Tool | null;
  since: string;
  /** This phone is signed in until then, also without internet. */
  until: string;
  /** Signed in only until the browser closes. */
  shared: boolean;
};

/** "mail": the email could not be sent. The others are the limits of ACC-03 and ACC-06. */
export type CodeState = "sent" | "wait" | "often" | "full" | "mail";

/**
 * Sends a code to any address, known or not, so the answer and the time it takes say nothing
 * about who has an account (ACC-04).
 */
export async function startCode(email: string, visitor: string): Promise<CodeState> {
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  const hashes = {
    p_address_hash: keyed("address", email),
    p_code_hash: keyed("code", `${email}:${code}`),
  };
  const state = answer<"send" | "wait" | "often" | "full">(
    await database().rpc("tools_start_code", {
      ...hashes,
      p_visitor_hash: keyed("visitor", visitor),
    }),
  );
  if (state !== "send") return state;
  if (await sendCode(email, code)) return "sent";
  answer(await database().rpc("tools_forget_code", hashes));
  return "mail";
}

export type SignedIn =
  | { state: "in"; person: Person; secret: string }
  /** "name": the address is new, and the code stays good until the name is there too. */
  | { state: "name" | "wrong" | "over" };

export async function signIn(o: {
  email: string;
  code: string;
  name?: string;
  news: boolean;
  tool: Tool | null;
  shared: boolean;
}): Promise<SignedIn> {
  const secret = newSecret();
  const result = answer<{ state: "in" | "name" | "wrong" | "over"; person?: Person }>(
    await database().rpc("tools_sign_in", {
      p_email: o.email,
      p_address_hash: keyed("address", o.email),
      p_code_hash: keyed("code", `${o.email}:${o.code}`),
      p_phone_hash: secretHash(secret),
      p_name: o.name,
      p_news: o.news,
      p_tool: o.tool ?? undefined,
      p_shared: o.shared,
    }),
  );
  if (result.state !== "in") return { state: result.state };
  if (!result.person) throw new AccountsOff("An account without a person");
  return { state: "in", person: result.person, secret };
}

/** The account of the phone that keeps this secret, or null. */
export async function whoIs(secret: string): Promise<Person | null> {
  return answer(await database().rpc("tools_me", { p_phone_hash: secretHash(secret) }));
}

/** "This computer is shared": the sign-in ends soon and is not renewed. */
export async function shareSignIn(secret: string): Promise<void> {
  answer(await database().rpc("tools_share", { p_phone_hash: secretHash(secret) }));
}

export async function changePerson(
  secret: string,
  name: string,
  news: boolean | undefined,
): Promise<Person | null> {
  return answer(
    await database().rpc("tools_change", {
      p_phone_hash: secretHash(secret),
      p_name: name,
      p_news: news,
    }),
  );
}

export async function changeEmail(
  secret: string,
  email: string,
  code: string,
): Promise<{ state: "in"; person: Person } | { state: "wrong" | "over" | "taken" | "out" }> {
  return answer(
    await database().rpc("tools_change_email", {
      p_phone_hash: secretHash(secret),
      p_email: email,
      p_address_hash: keyed("address", email),
      p_code_hash: keyed("code", `${email}:${code}`),
    }),
  );
}

export async function signOut(secret: string): Promise<void> {
  answer(await database().rpc("tools_sign_out", { p_phone_hash: secretHash(secret) }));
}

/** Deletes the account and signs out every phone. False when this phone was signed out. */
export async function deletePerson(secret: string): Promise<boolean> {
  return answer(await database().rpc("tools_delete", { p_phone_hash: secretHash(secret) }));
}

export async function stopNews(code: string): Promise<boolean> {
  return answer(await database().rpc("tools_stop_news", { p_stop_code: code }));
}
