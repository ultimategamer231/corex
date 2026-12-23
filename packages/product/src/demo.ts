import { DEMOS, type DemoInstance, type DemoName } from "@corex/core/demo";
import { isDemoMode } from "@corex/core/env";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Shown when a visitor tries something the demo turns off (SPEC.md 11.3). */
export const DEMO_DISABLED = "This is turned off in the demo.";

/** Largest export the demo allows (SPEC.md 11.3). */
export const DEMO_EXPORT_ROWS = 200;

/**
 * The public demo called `name`, or null outside DEMO_MODE. Reads only DEMO_MODE, so
 * sign-in pages work before the rest of the environment is checked.
 */
export function demoNamed(name: DemoName): DemoInstance | null {
  return isDemoMode(process.env) ? DEMOS[name] : null;
}

/** "Get this system": the website quote page with this product prefilled. */
export function quoteUrl(demo: DemoInstance): string {
  const root = process.env.NEXT_PUBLIC_ROOT_DOMAIN?.trim() || "corexlr.com";
  return `https://${root}/contact?product=${demo.quoteProduct}&from=demo-${demo.name}`;
}

/** Calls a yes/no counter of the demo database layer; anything but a clear yes is no. */
export async function demoAllows(
  db: SupabaseClient,
  fn: "demo_write_allowed" | "demo_rate_hit",
  args?: Record<string, string | number>,
): Promise<boolean> {
  const result: { data: unknown; error: unknown } = await db.rpc(fn, args);
  return !result.error && result.data === true;
}
