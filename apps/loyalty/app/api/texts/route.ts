import { createHash, timingSafeEqual } from "node:crypto";
import { todayIso } from "@corex/product/format";
import { connection } from "next/server";
import { getWelcome } from "@/lib/guest";
import { smsSender } from "@corex/product/sms";
import { getAccess } from "@corex/product/subscription";
import { getAdminSupabase } from "@/lib/supabase";
import { businessOf, sendAllTexts } from "@/lib/texts";

export const maxDuration = 60;

const hash = (text: string) => createHash("sha256").update(text).digest();

/**
 * Sends the day's text messages. Vercel calls it every morning (vercel.json) with
 * `Authorization: Bearer <CRON_SECRET>`; without that secret it does nothing. Businesses
 * without an SMS account, or with the switch in Settings off, get the message list only.
 */
export async function GET(request: Request): Promise<Response> {
  await connection();
  const secret = process.env.CRON_SECRET ?? "";
  const given = request.headers.get("authorization") ?? "";
  if (secret.length < 16 || !timingSafeEqual(hash(given), hash(`Bearer ${secret}`))) {
    return Response.json({ ok: false }, { status: 401 });
  }
  if ((await getAccess()).mode !== "open") return Response.json({ ok: true, off: true });
  const sender = smsSender();
  const { orgName, currency, timezone, options } = await getWelcome();
  if (!sender || !options.sms_auto) return Response.json({ ok: true, off: true });
  const business = businessOf({ orgName, baseCurrency: currency }, options, todayIso(timezone));
  return Response.json({ ok: true, ...(await sendAllTexts(getAdminSupabase(), sender, business)) });
}
