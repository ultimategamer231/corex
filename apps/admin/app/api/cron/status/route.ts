import { cronRoute } from "@/lib/cron";
import { runStatusChecks } from "@/lib/status-check";
import { getServiceSupabase } from "@/lib/supabase";

/**
 * System status (audit round A3), called every 10 minutes by GitHub Actions
 * (.github/workflows/admin-status.yml) with `Authorization: Bearer <CRON_SECRET>`.
 */
const handle = cronRoute("status check", async (context) => {
  // Counts only: the answer is printed in the public repository's workflow log.
  const { checked, down, changes } = await runStatusChecks(getServiceSupabase(context));
  return { checked, down, changed: changes.length };
});

export const GET = handle;
export const POST = handle;
