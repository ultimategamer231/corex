import { createHash, timingSafeEqual } from "node:crypto";
import { smsSender } from "@corex/product/sms";
import { getAccess } from "@corex/product/subscription";
import { connection } from "next/server";
import { getAdminSupabase } from "@/lib/supabase";
import { sendAllReminders } from "@/lib/texts";

export const maxDuration = 60;

const hash = (text: string) => createHash("sha256").update(text).digest();

/**
 * Sends tomorrow's reminders by SMS. Vercel calls it every morning (vercel.json) with
 * `Authorization: Bearer <CRON_SECRET>`; without that secret it does nothing. A center without
 * an SMS account, or with SMS switched off in Settings, gets reception's list only.
 */
export async function GET(request: Request): Promise<Response> {
  await connection();
  const secret = process.env.CRON_SECRET ?? "";
  const given = request.headers.get("authorization") ?? "";
  if (secret.length < 16 || !timingSafeEqual(hash(given), hash(`Bearer ${secret}`)))
    return Response.json({ ok: false }, { status: 401 });
  if ((await getAccess()).mode !== "open") return Response.json({ ok: true, off: true });
  const sender = smsSender();
  const admin = getAdminSupabase();
  const [settings, feature] = await Promise.all([
    admin.from("settings").select("org_name, phone, timezone").maybeSingle(),
    admin.from("features").select("bought, enabled").eq("id", "sms_messages").maybeSingle(),
  ]);
  if (settings.error) throw new Error(settings.error.message);
  if (feature.error) throw new Error(feature.error.message);
  if (!sender || !settings.data || !feature.data?.bought || !feature.data.enabled)
    return Response.json({ ok: true, off: true });
  const { org_name: orgName, phone, timezone } = settings.data;
  return Response.json({
    ok: true,
    ...(await sendAllReminders(admin, sender, { orgName, phone, timezone })),
  });
}
