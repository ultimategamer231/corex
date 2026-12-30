import { createHash, timingSafeEqual } from "node:crypto";
import type { Json } from "@corex/db/types/finance";
import { getAccess } from "@corex/product/subscription";
import { connection } from "next/server";
import { getAdminSupabase } from "@/lib/supabase";

const hash = (text: string) => createHash("sha256").update(text).digest();
/** The database takes no more either (check_day_message). */
const LARGEST = 200_000;
const no = (status: number, message: string, more: object = {}) =>
  Response.json({ ok: false, message, ...more }, { status });

/**
 * The totals of one day from another Corex system (FIN-90; the format is in
 * docs/finance-plan.md, "Totals from other Corex systems"). It carries
 * `Authorization: Bearer <DAY_TOTALS_SECRET>`; without that secret nothing is taken. The same
 * message again changes nothing, so the other system may send until it gets an answer.
 */
export async function POST(request: Request): Promise<Response> {
  await connection();
  const secret = process.env.DAY_TOTALS_SECRET ?? "";
  const given = request.headers.get("authorization") ?? "";
  if (secret.length < 24 || !timingSafeEqual(hash(given), hash(`Bearer ${secret}`)))
    return no(401, "The key is missing or wrong");
  if ((await getAccess()).mode !== "open") return no(403, "This system only shows its books now");
  if (Number(request.headers.get("content-length")) > LARGEST)
    return no(413, "The message is too long");
  const text = await request.text();
  if (text.length > LARGEST) return no(413, "The message is too long");
  let message: Json;
  try {
    message = JSON.parse(text) as Json;
  } catch {
    return no(400, "The message is not in the right format");
  }
  const { data, error } = await getAdminSupabase().rpc("receive_day", { p: message });
  if (!error) return Response.json({ ok: true, ...(data as object) });
  // 22023: the message is wrong. 23505: this day is here with other figures.
  if (error.code === "22023" || error.code === "23505") {
    let detail: object = {};
    try {
      detail = JSON.parse(error.details ?? "{}") as object;
    } catch {
      // Not every refusal says more.
    }
    return no(error.code === "22023" ? 422 : 409, error.message, detail);
  }
  if (error.code === "P0001") return no(409, error.message);
  throw new Error(error.message);
}
