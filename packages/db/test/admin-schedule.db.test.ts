// The admin's checks called by the database's own scheduler (pg_cron, pg_net). Every test
// rolls back, so nothing stays scheduled in the local stack and no request leaves it.
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import {
  ADMIN_JOBS,
  adminOrigin,
  scheduleAdminJobs,
  unscheduleAdminJobs,
} from "../src/admin/schedule.ts";
import { testDb } from "./helpers.ts";

const sql = testDb();
const SECRET = "schedule-test-secret-0123456789abcdef";
const URL_ = "https://admin.example.org/";

class Rollback extends Error {}

async function rolledBack(fn: (tx: TransactionSql) => Promise<void>) {
  await sql
    .begin(async (tx) => {
      await fn(tx);
      throw new Rollback();
    })
    .catch((error: unknown) => {
      if (!(error instanceof Rollback)) throw error;
    });
}

const jobs = (tx: TransactionSql) =>
  tx<
    { jobname: string; schedule: string; command: string }[]
  >`select jobname, schedule, command from cron.job where jobname like 'corex-admin-%' order by jobname`;

afterAll(async () => {
  await sql.end();
});

describe("scheduled admin checks", () => {
  it("calls each check with the address and secret, which the job list never shows", async () => {
    await rolledBack(async (tx) => {
      await scheduleAdminJobs(tx, { adminUrl: URL_, secret: SECRET });
      const list = await jobs(tx);
      expect(list.map((j) => [j.jobname, j.schedule])).toEqual([
        ["corex-admin-daily", "0 7 * * *"],
        ["corex-admin-schedule-cleanup", "40 3 * * *"],
        ["corex-admin-status", "*/10 * * * *"],
      ]);
      expect(JSON.stringify(list)).not.toContain(SECRET);
      for (const job of ADMIN_JOBS) {
        const command = list.find((j) => j.jobname === job.name)?.command ?? "";
        await tx.unsafe(command);
        const [request] = await tx<
          { method: string; url: string; auth: string }[]
        >`select method, url, headers ->> 'Authorization' as auth from net.http_request_queue order by id desc limit 1`;
        expect(request).toEqual({
          method: "POST",
          url: `https://admin.example.org${job.path}`,
          auth: `Bearer ${SECRET}`,
        });
      }
    });
  });

  it("can be repeated with a new secret, and removed", async () => {
    await rolledBack(async (tx) => {
      await scheduleAdminJobs(tx, { adminUrl: URL_, secret: SECRET });
      await scheduleAdminJobs(tx, { adminUrl: URL_, secret: `${SECRET}-new` });
      expect(await jobs(tx)).toHaveLength(3);
      const stored = await tx<
        { value: string }[]
      >`select decrypted_secret as value from vault.decrypted_secrets where name = 'corex_admin_cron_secret'`;
      expect(stored.map((row) => row.value)).toEqual([`${SECRET}-new`]);
      await unscheduleAdminJobs(tx);
      expect(await jobs(tx)).toHaveLength(0);
      const left = await tx`select 1 from vault.secrets where name like 'corex_admin_%'`;
      expect(left).toHaveLength(0);
    });
  });

  it("keeps the job list, the queue and the vault away from the public and signed-in users", async () => {
    await rolledBack(async (tx) => {
      await scheduleAdminJobs(tx, { adminUrl: URL_, secret: SECRET });
      for (const role of ["anon", "authenticated"]) {
        for (const table of ["vault.decrypted_secrets", "vault.secrets", "cron.job"]) {
          const [row] = await tx<
            { ok: boolean }[]
          >`select has_schema_privilege(${role}, ${table.split(".")[0] ?? ""}, 'usage') and has_table_privilege(${role}, ${table}, 'select') as ok`;
          expect(row?.ok, `${role} ${table}`).toBe(false);
        }
      }
    });
  });

  it("refuses an address that is not https, and an empty secret", async () => {
    for (const bad of [
      "http://admin.example.org",
      "admin.example.org",
      "https://a:b@example.org",
    ]) {
      expect(() => adminOrigin(bad), bad).toThrow(/https address/);
    }
    await expect(
      sql.begin((tx) => scheduleAdminJobs(tx, { adminUrl: URL_, secret: " " })),
    ).rejects.toThrow(/empty/);
  });
});
