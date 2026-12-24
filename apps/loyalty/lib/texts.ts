import type { DbError } from "@corex/product/errors";
import { type DueMessage, messageText } from "./messages";
import type { Options } from "./options";
import type { SmsSender } from "@corex/product/sms";
import type { LoyaltyDb } from "./supabase";

/** Protects the client's SMS balance if something goes wrong. */
const PER_RUN = 200;
/** After this many failures in a month a number is left alone. */
const MAX_FAILURES = 3;
const AT_ONCE = 5;
const TIME_MS = 40_000;

export type SmsBusiness = Omit<Parameters<typeof messageText>[1], "address">;

/**
 * Sends one text. It is written down first: if this stops halfway, the guest misses one
 * message and never gets it twice. Returns null when someone else already sent it.
 */
export async function sendText(
  admin: LoyaltyDb,
  sender: SmsSender,
  row: DueMessage,
  business: SmsBusiness,
  by: string | null,
): Promise<"sent" | "failed" | null> {
  const body = messageText(row, { ...business, address: sender.address });
  const { data: id, error } = await admin.rpc("log_message_row", {
    p_guest: row.guest_id,
    p_kind: row.kind,
    // The database takes null here; the generated types do not know that.
    p_reward: row.reward_id as string,
    p_channel: "sms",
    p_body: body,
    p_status: "sent",
    p_by: by as string,
  });
  if (error) {
    if (error.code === "23505") return null;
    throw new Error(error.message);
  }
  const result = await sender.send(row.phone, body);
  if (result === "failed") {
    const { error: update } = await admin
      .from("messages")
      .update({ status: "failed" })
      .eq("id", id);
    if (update) throw new Error(update.message);
  }
  return result;
}

/** The daily round: every guest who is due, a few at a time. */
export async function sendAllTexts(
  admin: LoyaltyDb,
  sender: SmsSender,
  business: SmsBusiness,
): Promise<{ sent: number; failed: number; left: number }> {
  const monthAgo = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [due, failures] = await Promise.all([
    admin
      .rpc("messages_due_rows")
      .limit(PER_RUN * 2)
      .then(data),
    admin
      .from("messages")
      .select("guest_id")
      .eq("channel", "sms")
      .eq("status", "failed")
      .gte("created_at", monthAgo)
      .order("created_at", { ascending: false })
      .limit(1000)
      .then(data),
  ]);
  const failed = new Map<string, number>();
  for (const { guest_id } of failures) failed.set(guest_id, (failed.get(guest_id) ?? 0) + 1);
  const rows = due.filter((d) => (failed.get(d.guest_id) ?? 0) < MAX_FAILURES).slice(0, PER_RUN);
  const count = { sent: 0, failed: 0, left: 0 };
  const stop = Date.now() + TIME_MS;
  for (let i = 0; i < rows.length; i += AT_ONCE) {
    if (Date.now() > stop) {
      count.left = rows.length - i;
      break;
    }
    const results = await Promise.all(
      rows.slice(i, i + AT_ONCE).map((row) => sendText(admin, sender, row, business, null)),
    );
    for (const result of results) if (result) count[result] += 1;
  }
  return count;
}

function data<T>(result: { data: T | null; error: DbError | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data as T;
}

export const businessOf = (
  settings: { orgName: string; baseCurrency: SmsBusiness["currency"] },
  options: Options,
  today: string,
): SmsBusiness => ({
  options,
  orgName: settings.orgName,
  currency: settings.baseCurrency,
  today,
});
