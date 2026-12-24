// The public demo only: a guest for this visitor, and moving that guest on to the next
// visit. The functions exist only in the demo's schema (packages/db/loyalty-demo).
import { newSecret, secretHash } from "@corex/product/device-secret";
import type { SupabaseClient } from "@supabase/supabase-js";
import { demoInstance } from "./demo";
import { deviceHash, getGuest, guestDatabase, rememberDevice } from "./guest";

async function call(name: string, args: Record<string, string>): Promise<unknown> {
  if (!demoInstance()) throw new Error("Only in the demo.");
  // The generated types describe client schemas, which do not have these functions.
  const result: { data: unknown; error: { message: string } | null } = await (
    guestDatabase() as unknown as SupabaseClient
  ).rpc(name, args);
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

/** This browser's guest, or a new one with three visits on the card. Server actions only. */
export async function openDemoGuest(): Promise<string> {
  if (!(await getGuest())) {
    const secret = newSecret();
    await call("demo_visitor", { p_token_hash: secretHash(secret) });
    await rememberDevice(secret);
  }
  return "/me";
}

/** Moves a card stamped today to the day after; a new card gets three earlier visits. */
export async function demoNextVisit(): Promise<boolean> {
  const hash = await deviceHash();
  return hash !== null && (await call("demo_next_visit", { p_token_hash: hash })) === true;
}

/** The made-up number the demo keeps in place of a real one. */
export async function demoPhone(number: string): Promise<string> {
  return String(await call("demo_phone", { p_phone: number }));
}
