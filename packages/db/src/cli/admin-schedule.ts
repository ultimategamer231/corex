// pnpm admin:schedule [--project <label>] [--off true]
// Lets the database itself call Corex Admin's checks on time (pg_cron and pg_net, free on
// Supabase): the status check every 10 minutes, the daily check at 07:00 Monrovia time.
// Reads ADMIN_URL and CRON_SECRET (the same value as in the admin's Vercel project) and
// keeps them in the database's Vault. Run it again after changing either; --off removes it.
import { z } from "zod";
import { ADMIN_JOBS, scheduleAdminJobs, unscheduleAdminJobs } from "../admin/schedule.ts";
import { connect } from "../db.ts";
import { databaseUrl } from "../env.ts";
import { parseOptions, run } from "./args.ts";

const options = parseOptions("admin:schedule [--project <label>] [--off true]", {
  project: z.string().optional(),
  off: z.enum(["true", "false"]).default("false"),
});

run(async () => {
  const sql = connect(databaseUrl(options.project));
  try {
    if (options.off === "true") {
      await sql.begin((tx) => unscheduleAdminJobs(tx));
      console.log("The database no longer calls the admin's checks.");
      return;
    }
    const { ADMIN_URL: adminUrl, CRON_SECRET: secret } = process.env;
    if (!adminUrl || !secret) throw new Error("Set ADMIN_URL and CRON_SECRET first.");
    await sql.begin((tx) => scheduleAdminJobs(tx, { adminUrl, secret }));
    console.log(`Scheduled: ${ADMIN_JOBS.map((job) => `${job.name} (${job.cron})`).join(", ")}.`);
  } finally {
    await sql.end();
  }
});
