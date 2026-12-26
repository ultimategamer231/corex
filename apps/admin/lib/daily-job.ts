import { billingEmail, emailInvoice } from "./invoice-email";
import type { ReminderStage } from "./invoice-email-text";
import { sendPush } from "./push";
import { closingMessage, dailyMessage } from "./push-messages";
import type { RequestContext } from "./request-context";
import type { AdminDb } from "./supabase";
import { cleanToolsAccounts } from "./tools-unused";

type JobResult = {
  run_id: string;
  renewals: { invoice_id: string; sent: boolean }[];
  reminders: { reminder_id: string; invoice_id: string; stage: ReminderStage; queued: boolean }[];
  summary: Record<string, unknown>;
};

export type DailyJobOutcome = {
  runId: string;
  summary: Record<string, unknown>;
  emails: { sent: number; failed: number; noAddress: number };
};

export function clientEmailOn(): boolean {
  return process.env.CLIENT_EMAIL_ENABLED === "true";
}

/** The 07:00 summary for phones, once a day and only when something needs attention. */
async function notifyDaily(service: AdminDb): Promise<void> {
  const { data } = await service.rpc("attention_items", {});
  if (!data?.length) return;
  await sendPush(service, dailyMessage(data.length), { once: "daily" });
  // The two titles attention_items() gives in the last two days.
  const closing = data.filter(
    (i) => i.kind === "ending" && /(tonight|tomorrow night)$/.test(i.title),
  );
  if (closing.length > 0)
    await sendPush(service, closingMessage(closing.length), { once: "closing" });
}

/**
 * The Privacy Policy's promises: quote requests with no contact for a year are deleted (F5),
 * buyers' names and numbers go two years after their order (HUBA-14), and accounts of Corex
 * Tools that nobody uses go after two years and one email.
 */
async function removeOldDetails(service: AdminDb) {
  const leads = await service.rpc("purge_stale_leads", {});
  const buyers = await service.rpc("purge_hub_buyers", {});
  const tools = await cleanToolsAccounts(service).catch((error: unknown) => ({
    deleted: 0,
    problem: error instanceof Error ? error.message : "Corex Tools accounts",
  }));
  return {
    deleted: {
      ...(leads.data ? { stale_leads_deleted: leads.data } : {}),
      ...(tools.deleted ? { tools_accounts_deleted: tools.deleted } : {}),
    },
    problems: [leads.error?.message, buyers.error?.message, tools.problem].filter(
      (m) => m !== undefined,
    ),
  };
}

/**
 * The daily job (SPEC-ADMIN.md 10). The database does the work in one transaction
 * (daily_job: renewal invoices, reminders, the run log); this then emails what it
 * sent or queued, only when client email is on. Running it twice in a day changes
 * nothing the second time, so a clean-up that fails is reported last: the reminders of the
 * day would otherwise never go out.
 */
export async function runDailyJob(
  service: AdminDb,
  trigger: "schedule" | "manual",
  context?: RequestContext,
): Promise<DailyJobOutcome> {
  const email = clientEmailOn();
  const { data, error } = await service.rpc("daily_job", { p_email: email, p_trigger: trigger });
  if (error) throw new Error(error.message);
  const result = data as unknown as JobResult;
  const { deleted, problems } = await removeOldDetails(service);
  if (Object.keys(deleted).length > 0) {
    result.summary = { ...result.summary, ...deleted };
    await service
      .from("job_runs")
      .update({ summary: result.summary as never })
      .eq("id", result.run_id);
  }
  if (trigger === "schedule") await notifyDaily(service);
  const emails = email
    ? await emailClients(service, result, context)
    : { sent: 0, failed: 0, noAddress: 0 };
  if (problems.length > 0) throw new Error(problems.join("; "));
  return { runId: result.run_id, summary: result.summary, emails };
}

/** Emails the renewal invoices and reminders of this run to the clients. */
async function emailClients(
  service: AdminDb,
  result: JobResult,
  context?: RequestContext,
): Promise<DailyJobOutcome["emails"]> {
  const emails = { sent: 0, failed: 0, noAddress: 0 };
  const clientOf = async (invoiceId: string) => {
    const { data: row } = await service
      .from("invoices")
      .select("party_id")
      .eq("id", invoiceId)
      .maybeSingle();
    return row ? billingEmail(service, row.party_id) : null;
  };
  const count = (status: string) => {
    if (status === "sent") emails.sent += 1;
    else emails.failed += 1;
  };

  for (const r of result.renewals.filter((x) => x.sent)) {
    const to = await clientOf(r.invoice_id);
    if (!to) {
      emails.noAddress += 1;
      continue;
    }
    const sent = await emailInvoice(service, r.invoice_id, to, { context });
    if (sent.kind === "done") count(sent.status);
  }
  for (const r of result.reminders.filter((x) => x.queued)) {
    const to = await clientOf(r.invoice_id);
    let status = "failed";
    if (to) {
      const sent = await emailInvoice(service, r.invoice_id, to, { reminder: r.stage, context });
      status = sent.kind === "done" ? sent.status : "failed";
      count(status);
    } else {
      emails.noAddress += 1;
    }
    await service
      .from("renewal_reminders")
      .update({ status: status === "sent" ? "sent" : "failed", sent_to: to })
      .eq("id", r.reminder_id);
  }
  return emails;
}

/** Constant-time comparison of the cron secret. */
export function secretMatches(given: string | null, expected: string | undefined): boolean {
  if (!given || !expected || expected.length < 32) return false;
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(expected);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}
