import { redirect } from "next/navigation";
import { rows, selectAll } from "@corex/product/queries";
import type { InvoiceDoc } from "./document";
import type { ReminderMode } from "./reminder-modes";
import { daysAfter } from "./form-starts";
import type { FinanceDb } from "./supabase";

export async function loadReminderRules(db: FinanceDb) {
  const [business, steps] = await Promise.all([
    db.from("business").select("reminders").maybeSingle().then(rows),
    db
      .from("reminder_steps")
      .select("id, days, subject, words")
      .eq("active", true)
      .order("days")
      .limit(20)
      .then(rows),
  ]);
  const { reminders } = (business as { reminders: string } | null) ?? redirect("/start");
  return { mode: reminders as ReminderMode, steps };
}

/** Whom to remind now (due_reminders in the database). */
export const loadDueReminders = (db: FinanceDb) =>
  selectAll((from, to) =>
    db.rpc("due_reminders").order("due_date").order("invoice_id").range(from, to),
  );

/** The words for reminding of one late invoice by hand; null when no rule fits. */
export async function reminderFor(db: FinanceDb, doc: InvoiceDoc, today: string) {
  const { due } = doc;
  if (doc.open <= 0 || !due || due >= today) return null;
  const { mode, steps } = await loadReminderRules(db);
  const step = steps.findLast((s) => daysAfter(due, s.days) <= today);
  if (mode === "off" || !step) return null;
  const { data } = await db
    .from("messages")
    .select("id")
    .eq("document_id", doc.id)
    .eq("step_id", step.id)
    .limit(1);
  return {
    subject: step.subject,
    words: step.words,
    ...(data?.length === 0 ? { step: step.id } : {}),
  };
}
