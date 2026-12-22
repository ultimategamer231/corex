// Corex Admin for Android, block M4 (docs/admin-android-plan.md, Section 4): who gets a
// notification, and rate-limit counters that no longer reset each other.
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrateSchema } from "../src/migrations.ts";
import { asAdmin, asServiceRole, type TestAdmin, verifiedAdmin } from "./admin-helpers.ts";
import { deleteTestUsers, dropSchemas, localKeys, testDb, uniqueSchema } from "./helpers.ts";

const sql = testDb();
const keys = localKeys();
const schema = uniqueSchema("push");
const users: string[] = [];
let ama: TestAdmin;
let kojo: TestAdmin;

const phones = new Map<string, string>();

/** Sets up a phone with a push token in this admin's session and returns the token. */
async function phone(admin: TestAdmin, token = `fcm-${randomUUID()}-token`): Promise<string> {
  const hash = createHash("sha256").update(randomUUID()).digest("hex");
  const rows = await asAdmin(sql, admin, (tx) =>
    tx.unsafe<{ id: string }[]>(
      `select id from ${schema}.register_admin_device($1, '1.0.0', 'Phone', $2)`,
      [hash, token],
    ),
  );
  phones.set(token, rows[0]?.id ?? "");
  return token;
}

const targets = (kind: string, except: string | null = null, only: string | null = null) =>
  asServiceRole(sql, async (tx) => {
    const rows = await tx.unsafe<{ push_token: string }[]>(
      `select push_token from ${schema}.notification_targets($1, $2, $3)`,
      [kind, except, only],
    );
    return rows.map((r) => r.push_token).sort();
  });

let amaPhone: string;
let kojoPhone: string;

beforeAll(async () => {
  await migrateSchema(sql, schema, "admin");
  ama = await verifiedAdmin(sql, keys, schema, "pushama", users);
  kojo = await verifiedAdmin(sql, keys, schema, "pushkojo", users);
  amaPhone = await phone(ama);
  kojoPhone = await phone(kojo);
});

afterAll(async () => {
  await dropSchemas(sql, schema);
  await deleteTestUsers(keys, ...users);
  await sql.end();
});

describe("who gets a notification", () => {
  it("follows the approved defaults: everything but the daily summary", async () => {
    const both = [amaPhone, kojoPhone].sort();
    for (const kind of ["new_leads", "payments", "systems"])
      expect(await targets(kind)).toEqual(both);
    expect(await targets("daily_summary")).toEqual([]);
  });

  it("follows each person's own choices", async () => {
    await asServiceRole(sql, (tx) =>
      tx.unsafe(
        `insert into ${schema}.notification_prefs (admin_id, payments, daily_summary)
         values ($1, false, true)`,
        [ama.adminId],
      ),
    );
    expect(await targets("payments")).toEqual([kojoPhone]);
    expect(await targets("daily_summary")).toEqual([amaPhone]);
    expect(await targets("systems")).toHaveLength(2);
  });

  it("leaves out the person who caused it, and sends a test only to one person", async () => {
    expect(await targets("systems", ama.adminId)).toEqual([kojoPhone]);
    // Ama turned payments off; a test still reaches her.
    expect(await targets("test", null, ama.adminId)).toEqual([amaPhone]);
    await expect(targets("test")).rejects.toThrow(/one person/);
    await expect(targets("gossip")).rejects.toThrow(/Unknown kind/);
  });

  it("stops for a phone that signed out, was removed, or belongs to a removed admin", async () => {
    const signedOut = await verifiedAdmin(sql, keys, schema, "pushout", users);
    const token = await phone(signedOut);
    expect(await targets("systems")).toContain(token);
    // Unused for longer than a session lasts, but never signed out: still told.
    await sql.unsafe(
      `update ${schema}.admin_sessions set last_seen_at = now() - interval '9 days' where session_id = $1`,
      [signedOut.sessionId],
    );
    expect(await targets("systems")).toContain(token);
    await sql.unsafe(
      `update ${schema}.admin_sessions set revoked_at = now() where session_id = $1`,
      [signedOut.sessionId],
    );
    expect(await targets("systems")).not.toContain(token);

    const removedPhone = await verifiedAdmin(sql, keys, schema, "pushlost", users);
    const lost = await phone(removedPhone);
    await sql.unsafe(`update ${schema}.admin_devices set removed_at = now() where id = $1`, [
      phones.get(lost) ?? "",
    ]);
    expect(await targets("systems")).not.toContain(lost);

    const leaver = await verifiedAdmin(sql, keys, schema, "pushleaver", users);
    const left = await phone(leaver);
    await sql.unsafe(`update ${schema}.admins set status = 'removed' where id = $1`, [
      leaver.adminId,
    ]);
    expect(await targets("systems")).not.toContain(left);
  });

  it("only the server can list push tokens; admins see just whether they are on", async () => {
    await expect(
      asAdmin(sql, ama, (tx) =>
        tx.unsafe(`select * from ${schema}.notification_targets('systems')`),
      ),
    ).rejects.toThrow(/permission denied/);
    const rows = await asAdmin(sql, ama, (tx) =>
      tx.unsafe<{ notifications_on: boolean }[]>(
        `select notifications_on from ${schema}.admin_devices where id = $1`,
        [phones.get(amaPhone) ?? ""],
      ),
    );
    expect(rows).toEqual([{ notifications_on: true }]);
  });
});

describe("rate limits", () => {
  const hit = (key: string, limit: number, window: number) =>
    asServiceRole(sql, async (tx) => {
      const [row] = await tx.unsafe<{ ok: boolean }[]>(
        `select ${schema}.hit_rate_limit($1, $2, $3) as ok`,
        [key, limit, window],
      );
      return row?.ok;
    });

  it("a short limit no longer resets a longer one", async () => {
    expect(await hit("push:daily", 1, 86_400)).toBe(true);
    for (let i = 0; i < 3; i += 1) await hit(`short:${i}`, 5, 1);
    expect(await hit("push:daily", 1, 86_400)).toBe(false);
  });

  it("counters older than two days are deleted", async () => {
    await sql.unsafe(
      `insert into ${schema}.rate_limits (key, window_start, hits) values ('old', now() - interval '3 days', 4)`,
    );
    await hit("new", 5, 60);
    const rows = await sql.unsafe(`select key from ${schema}.rate_limits where key = 'old'`);
    expect(rows).toHaveLength(0);
  });
});
