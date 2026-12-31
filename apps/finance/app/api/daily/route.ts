import { createHash, timingSafeEqual } from "node:crypto";
import { appAddress } from "@corex/product/address";
import { rows } from "@corex/product/queries";
import { getAccess } from "@corex/product/subscription";
import { connection } from "next/server";
import { fetchLines } from "@/lib/bank/connect";
import { deliverAll } from "@/lib/deliver";
import { canEmail } from "@/lib/mail";
import { makeRepeating } from "@/lib/repeating";
import { getAdminSupabase } from "@/lib/supabase";

export const maxDuration = 60;

const hash = (text: string) => createHash("sha256").update(text).digest();

/**
 * Once a day (vercel.json): makes what repeats, counts the costs of the new month, compares the closed months, then sends what waits and today's reminders.
 * Vercel calls it with `Authorization: Bearer <CRON_SECRET>`; without that secret it does
 * nothing. Called twice it makes and sends nothing twice: the database sees to that (FIN-22).
 */
export async function GET(request: Request): Promise<Response> {
  await connection();
  const secret = process.env.CRON_SECRET ?? "";
  const given = request.headers.get("authorization") ?? "";
  if (secret.length < 16 || !timingSafeEqual(hash(given), hash(`Bearer ${secret}`)))
    return Response.json({ ok: false }, { status: 401 });
  if ((await getAccess()).mode !== "open") return Response.json({ ok: true, off: true });
  const admin = getAdminSupabase();
  const made = await makeRepeating(admin, 15_000);
  // New lines of connected banks (none until a company is behind lib/bank/connect.ts).
  await fetchLines(admin, { until: Date.now() + 5000 });
  // FIN-55, FIN-100: a spread cost and what loses value take their part of the month, before it can be closed.
  const counted = await admin.rpc("run_months");
  if (counted.error) throw new Error(counted.error.message);
  // FIN-32: a month that is over closes by itself, and nobody changed a closed one around the app.
  const changed = await admin.rpc("check_closed_months");
  if (changed.error) throw new Error(changed.error.message);
  // FIN-54: the list of stock says the same as the books.
  const [stock] = rows(await admin.rpc("stock_check"));
  if (canEmail()) {
    const { error } = await admin.rpc("plan_reminders");
    if (error) throw new Error(error.message);
  }
  const sent = await deliverAll(await appAddress(), 35_000);
  const same = !stock || Number(stock.list) === Number(stock.ledger);
  return Response.json(
    { ok: same, made, changed: changed.data, sent, ...(same ? {} : { stock }) },
    { status: same ? 200 : 500 },
  );
}
