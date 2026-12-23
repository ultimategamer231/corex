// The public demo only: the sample member's page for this visitor. The function exists only in
// the demo's schema (packages/db/church-demo).
import { newSecret, secretHash } from "@corex/product/device-secret";
import type { SupabaseClient } from "@supabase/supabase-js";
import { demoInstance } from "./demo";
import { getMe, memberDatabase, rememberPhone } from "./my";

/** Opens the page in this browser, unless one is open already. Server actions only. */
export async function openDemoMember(): Promise<string> {
  if (!demoInstance()) throw new Error("Only in the demo.");
  if (!(await getMe())) {
    const secret = newSecret();
    // The generated types describe client schemas, which do not have this function.
    const { error } = await (memberDatabase() as unknown as SupabaseClient).rpc("demo_member", {
      p_token_hash: secretHash(secret),
    });
    if (error) throw new Error(error.message);
    await rememberPhone(secret);
  }
  return "/my";
}
