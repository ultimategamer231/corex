import { z } from "zod";
import { cronRoute } from "@/lib/cron";
import { sendPush } from "@/lib/push";
import { newLeadMessage } from "@/lib/push-messages";
import { getServiceSupabase } from "@/lib/supabase";

const leadSchema = z.object({ leadId: z.uuid() });

/**
 * The website calls this after it saved a quote request, with `Authorization: Bearer
 * <LEAD_NOTIFY_SECRET>` and only the lead's id; phones that want it get "New website
 * lead" (docs/admin-android-plan.md, 4.3). Once per lead, and only for a lead saved in the
 * last hour, so the secret alone cannot be used to send notifications at will.
 */
export const POST = cronRoute(
  "lead notification",
  async (context, request) => {
    const parsed = leadSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new Error("Send a lead id.");
    const service = getServiceSupabase(context);
    const { data: lead } = await service
      .from("leads")
      .select("id")
      .eq("id", parsed.data.leadId)
      .gte("created_at", new Date(Date.now() - 3_600_000).toISOString())
      .maybeSingle();
    if (!lead) throw new Error("There is no new lead with this id.");
    const { status, sent } = await sendPush(service, newLeadMessage(lead.id), {
      once: `lead:${lead.id}`,
    });
    return { push: status, phones: sent };
  },
  "LEAD_NOTIFY_SECRET",
);
