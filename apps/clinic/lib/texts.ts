import type { SmsSender } from "@corex/product/sms";
import { whatsappNumber } from "@corex/core/phone";
import { reminderText } from "./booking";
import type { ClinicDb } from "./supabase";

/** Protects the client's SMS balance if something goes wrong. */
const PER_RUN = 200;
const AT_ONCE = 5;
const TIME_MS = 40_000;

export type Center = Parameters<typeof reminderText>[1];
export type Due = { appointment_id: string; name: string; phone: string; starts_at: string };

/**
 * Sends one reminder by text. It is written down first: if this stops halfway, the patient
 * misses one reminder and never gets it twice. Returns null when it was already sent.
 */
export async function sendReminder(
  admin: ClinicDb,
  sender: SmsSender,
  row: Due,
  center: Center,
  by: string | null,
): Promise<"sent" | "failed" | null> {
  const number = whatsappNumber(row.phone);
  if (!number) return "failed";
  const { data: id, error } = await admin.rpc("log_reminder", {
    p_appointment_id: row.appointment_id,
    p_channel: "sms",
    p_status: "sent",
    p_by: by ?? undefined,
  });
  // Sent by somebody else, moved or cancelled a moment ago.
  if (error?.code === "23505" || error?.code === "23514") return null;
  if (error) throw new Error(error.message);
  const result = await sender.send(`+${number}`, reminderText(row, center));
  if (result === "failed") {
    const { error: update } = await admin
      .from("reminders")
      .update({ status: "failed" })
      .eq("id", id);
    if (update) throw new Error(update.message);
  }
  return result;
}

/** The daily round: everybody who comes tomorrow and was not reminded, a few at a time. */
export async function sendAllReminders(admin: ClinicDb, sender: SmsSender, center: Center) {
  const { data, error } = await admin.rpc("reminders_due");
  if (error) throw new Error(error.message);
  // A number that failed once stays on reception's list and is not tried again by itself.
  const due = data.filter((d) => !d.sms_failed && whatsappNumber(d.phone)).slice(0, PER_RUN);
  const count = { sent: 0, failed: 0, left: 0 };
  const stop = Date.now() + TIME_MS;
  for (let i = 0; i < due.length; i += AT_ONCE) {
    if (Date.now() > stop) {
      count.left = due.length - i;
      break;
    }
    const results = await Promise.all(
      due.slice(i, i + AT_ONCE).map((row) => sendReminder(admin, sender, row, center, null)),
    );
    for (const result of results) if (result) count[result] += 1;
  }
  return count;
}
