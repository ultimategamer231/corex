import type { TransactionSql } from "postgres";

/** What Supabase's own scheduler calls, in UTC (Monrovia time is UTC all year). */
export const ADMIN_JOBS = [
  { name: "corex-admin-status", cron: "*/10 * * * *", path: "/api/cron/status" },
  { name: "corex-admin-daily", cron: "0 7 * * *", path: "/api/cron/daily" },
] as const;

const CLEANUP_JOB = "corex-admin-schedule-cleanup";
const URL_NAME = "corex_admin_url";
const SECRET_NAME = "corex_admin_cron_secret";

/** The admin's https address without a path, or an error in plain words. */
export function adminOrigin(value: string): string {
  let url: URL | null = null;
  try {
    url = new URL(value.trim());
  } catch {
    // Reported below, together with the other wrong addresses.
  }
  if (!url || url.protocol !== "https:" || url.username || url.password) {
    throw new Error("ADMIN_URL must be the admin's https address.");
  }
  return url.origin;
}

/**
 * The statement a job runs. It holds no secret: the address and the secret are read from
 * Supabase's Vault each time, so `cron.job` and its history never show them.
 */
export function jobCommand(path: string): string {
  const vault = (name: string) =>
    `(select decrypted_secret from vault.decrypted_secrets where name = '${name}')`;
  return (
    `select net.http_post(url := ${vault(URL_NAME)} || '${path}', ` +
    `headers := jsonb_build_object('Content-Type', 'application/json', ` +
    `'Authorization', 'Bearer ' || ${vault(SECRET_NAME)}), ` +
    `body := '{}'::jsonb, timeout_milliseconds := 90000)`
  );
}

async function saveSecret(tx: TransactionSql, name: string, value: string) {
  const [existing] = await tx<{ id: string }[]>`select id from vault.secrets where name = ${name}`;
  if (existing) await tx`select vault.update_secret(${existing.id}, ${value})`;
  else await tx`select vault.create_secret(${value}, ${name}, 'Corex Admin scheduled checks')`;
}

/**
 * Sets up, or refreshes, the admin's scheduled checks. Safe to repeat: a job with the same
 * name is replaced, so a new address or secret only needs another run.
 */
export async function scheduleAdminJobs(
  tx: TransactionSql,
  config: { adminUrl: string; secret: string },
): Promise<void> {
  const origin = adminOrigin(config.adminUrl);
  if (!config.secret.trim()) throw new Error("CRON_SECRET is empty.");
  // Plain statements: Postgres fails when a prepared "create extension" runs twice.
  await tx.unsafe("create extension if not exists pg_cron");
  await tx.unsafe("create extension if not exists pg_net");
  await saveSecret(tx, URL_NAME, origin);
  await saveSecret(tx, SECRET_NAME, config.secret);
  for (const job of ADMIN_JOBS) {
    await tx`select cron.schedule(${job.name}, ${job.cron}, ${jobCommand(job.path)})`;
  }
  // pg_cron keeps every run for ever; a week is enough to see what happened.
  await tx`select cron.schedule(${CLEANUP_JOB}, '40 3 * * *',
    ${`delete from cron.job_run_details where end_time < now() - interval '7 days'`})`;
}

/** Removes the jobs and the stored address and secret. The extensions stay. */
export async function unscheduleAdminJobs(tx: TransactionSql): Promise<void> {
  const names = [...ADMIN_JOBS.map((job) => job.name), CLEANUP_JOB];
  const [installed] = await tx<{ ok: boolean }[]>`select to_regclass('cron.job') is not null as ok`;
  if (installed?.ok) {
    await tx`select cron.unschedule(jobname) from cron.job where jobname in ${tx(names)}`;
  }
  await tx`delete from vault.secrets where name in ${tx([URL_NAME, SECRET_NAME])}`;
}
