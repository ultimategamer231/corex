// Corex Admin for Android, block M1 (docs/admin-android-plan.md): phones set up in the
// app, phone sessions (decision A2), removal (AUTH-07), access and the activity log.
import { createHash, randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrateSchema } from "../src/migrations.ts";
import { asAdmin, asServiceRole, type TestAdmin, verifiedAdmin } from "./admin-helpers.ts";
import {
  asUser,
  deleteTestUsers,
  dropSchemas,
  localKeys,
  testDb,
  uniqueSchema,
} from "./helpers.ts";

const sql = testDb();
const keys = localKeys();
const schema = uniqueSchema("phones");
const users: string[] = [];
let owner: TestAdmin;
let other: TestAdmin;

const installHash = () => createHash("sha256").update(randomUUID()).digest("hex");
let adminCount = 0;
const freshAdmin = () => verifiedAdmin(sql, keys, schema, `phone${(adminCount += 1)}x`, users);
const pushToken = () => `fcm-${randomUUID()}-${randomUUID()}`;

type Registered = { id: string; name: string; lock_after_minutes: number };

function register(
  who: { userId: string; sessionId: string },
  hash: string,
  options: { name?: string | null; version?: string; token?: string | null } = {},
): Promise<Registered> {
  return asAdmin(sql, who, async (tx) => {
    const [row] = await tx.unsafe<Registered[]>(
      `select * from ${schema}.register_admin_device($1, $2, $3, $4)`,
      [hash, options.version ?? "1.0.0", options.name ?? null, options.token ?? null],
    );
    if (!row) throw new Error("nothing returned");
    return row;
  });
}

/** A further verified session of the same admin, as if signed in on another device. */
async function newSession(
  admin: TestAdmin,
  method: "authenticator" | "trusted_device" = "authenticator",
): Promise<TestAdmin> {
  const sessionId = randomUUID();
  await sql.unsafe(
    `insert into ${schema}.admin_sessions (user_id, session_id, method) values ($1, $2, $3)`,
    [admin.userId, sessionId, method],
  );
  return { ...admin, sessionId };
}

const state = (who: TestAdmin) =>
  asAdmin(sql, who, async (tx) => {
    const [row] = await tx.unsafe<{ s: string }[]>(`select ${schema}.admin_session_state() as s`);
    return row?.s;
  });

const sessionRow = async (who: TestAdmin) => {
  const [row] = await sql.unsafe<{ device_id: string | null; revoked_at: Date | null }[]>(
    `select device_id, revoked_at from ${schema}.admin_sessions where session_id = $1`,
    [who.sessionId],
  );
  return row;
};

const idle = (who: TestAdmin, lastSeen: string, verified = "now()") =>
  sql.unsafe(
    `update ${schema}.admin_sessions set last_seen_at = ${lastSeen}, verified_at = ${verified}
     where session_id = $1`,
    [who.sessionId],
  );

beforeAll(async () => {
  await migrateSchema(sql, schema, "admin");
  owner = await verifiedAdmin(sql, keys, schema, "phoneowner", users);
  other = await verifiedAdmin(sql, keys, schema, "phoneother", users);
});

afterAll(async () => {
  await dropSchemas(sql, schema);
  await deleteTestUsers(keys, ...users);
  await sql.end();
});

describe("setting up a phone", () => {
  it("needs a sign-in with the authenticator code and a name, and links the session", async () => {
    const phone = await newSession(owner);
    const hash = installHash();
    await expect(register(phone, hash)).rejects.toThrow(/name/);
    const device = await register(phone, hash, { name: "  Galaxy A54 " });
    expect(device).toMatchObject({ name: "Galaxy A54", lock_after_minutes: 1 });
    expect((await sessionRow(phone))?.device_id).toBe(device.id);

    const viaTrusted = await newSession(owner, "trusted_device");
    await expect(register(viaTrusted, installHash(), { name: "Other" })).rejects.toThrow(
      /authenticator code/,
    );
    // A phone already set up may be linked to a later trusted-device sign-in.
    const again = await register(viaTrusted, hash, { version: "1.0.1" });
    expect(again.id).toBe(device.id);
    expect((await sessionRow(viaTrusted))?.device_id).toBe(device.id);
  });

  it("refuses password-only sessions, other people's phones and a fourth phone", async () => {
    const unverified = { userId: owner.userId, sessionId: randomUUID() };
    await expect(register(unverified, installHash(), { name: "X" })).rejects.toThrow(/Sign in/);

    const hash = installHash();
    await register(await newSession(owner), hash, { name: "Mine" });
    await expect(register(await newSession(other), hash)).rejects.toThrow(/someone else/);

    const solo = await verifiedAdmin(sql, keys, schema, "phonemany", users);
    for (let i = 0; i < 3; i += 1) {
      await register(await newSession(solo), installHash(), { name: `Phone ${i}` });
    }
    await expect(
      register(await newSession(solo), installHash(), { name: "Fourth" }),
    ).rejects.toThrow(/3 phones/);
  });

  it("keeps the app version and push token current, and moves a token to its new phone", async () => {
    const me = await freshAdmin();
    const token = pushToken();
    const first = await register(await newSession(me), installHash(), {
      name: "Old",
      token,
    });
    const hash = installHash();
    const second = await register(await newSession(me), hash, {
      name: "New",
      token,
      version: "1.2.3",
    });
    const rows = await sql.unsafe<{ id: string; push_token: string | null; app_version: string }[]>(
      `select id, push_token, app_version from ${schema}.admin_devices where id in ($1, $2)`,
      [first.id, second.id],
    );
    const byId = new Map(rows.map((r) => [r.id, r]));
    expect(byId.get(first.id)?.push_token).toBeNull();
    expect(byId.get(second.id)).toMatchObject({ push_token: token, app_version: "1.2.3" });

    // Starting the app without a new token keeps the stored one.
    await register(await newSession(me), hash, { version: "1.2.4" });
    const [kept] = await sql.unsafe<{ push_token: string }[]>(
      `select push_token from ${schema}.admin_devices where id = $1`,
      [second.id],
    );
    expect(kept?.push_token).toBe(token);
  });
});

describe("phone sessions (decision A2)", () => {
  it("a phone session stays signed in for days without use; a computer session does not", async () => {
    const phone = await freshAdmin();
    await register(phone, installHash(), { name: "Phone" });
    const computer = await newSession(phone);

    await idle(phone, "now() - interval '3 days'");
    await idle(computer, "now() - interval '5 hours'");
    expect(await state(phone)).toBe("ok");
    expect(await state(computer)).toBe("expired");
  });

  it("ends after 7 days without use", async () => {
    const phone = await freshAdmin();
    await register(phone, installHash(), { name: "Phone" });
    await idle(phone, "now() - interval '7 days 1 minute'");
    expect(await state(phone)).toBe("expired");
    expect((await sessionRow(phone))?.revoked_at).not.toBeNull();
  });

  it("ends after the trusted-device limit since its sign-in, even when used", async () => {
    const phone = await freshAdmin();
    await register(phone, installHash(), { name: "Phone" });
    await idle(phone, "now() - interval '2 minutes'", "now() - interval '31 days'");
    expect(await state(phone)).toBe("expired");

    const weekly = await freshAdmin();
    await register(weekly, installHash(), { name: "Phone" });
    await idle(weekly, "now() - interval '2 minutes'", "now() - interval '8 days'");
    await sql.unsafe(
      `update ${schema}.settings set config = config || '{"trusted_device_days": 7}'`,
    );
    try {
      expect(await state(weekly)).toBe("expired");
    } finally {
      await sql.unsafe(
        `update ${schema}.settings set config = config || '{"trusted_device_days": 30}'`,
      );
    }
  });

  it("records when a phone was last used", async () => {
    const phone = await freshAdmin();
    const device = await register(phone, installHash(), { name: "Phone" });
    await sql.unsafe(
      `update ${schema}.admin_devices set last_used_at = now() - interval '2 days' where id = $1`,
      [device.id],
    );
    await idle(phone, "now() - interval '2 days'");
    expect(await state(phone)).toBe("ok");
    const [row] = await sql.unsafe<{ recent: boolean }[]>(
      `select last_used_at > now() - interval '1 minute' as recent
       from ${schema}.admin_devices where id = $1`,
      [device.id],
    );
    expect(row?.recent).toBe(true);
  });
});

describe("removing a phone (AUTH-07)", () => {
  it("ends its sessions at once, drops its push token and cannot be undone", async () => {
    const me = await freshAdmin();
    const phone = await newSession(me);
    const hash = installHash();
    const device = await register(phone, hash, { name: "Lost", token: pushToken() });
    await asServiceRole(sql, (tx) =>
      tx.unsafe(`update ${schema}.admin_devices set removed_at = now() where id = $1`, [device.id]),
    );

    expect((await sessionRow(phone))?.revoked_at).not.toBeNull();
    expect(await state(phone)).toBe("unverified");
    const [row] = await sql.unsafe<{ push_token: string | null }[]>(
      `select push_token from ${schema}.admin_devices where id = $1`,
      [device.id],
    );
    expect(row?.push_token).toBeNull();

    await expect(register(await newSession(me), hash)).rejects.toThrow(/removed/);
    await expect(
      sql.unsafe(`update ${schema}.admin_devices set removed_at = null where id = $1`, [device.id]),
    ).rejects.toThrow(/cannot be restored/);
    await expect(
      sql.unsafe(`delete from ${schema}.admin_devices where id = $1`, [device.id]),
    ).rejects.toThrow(/never deleted/);
    await expect(
      sql.unsafe(`update ${schema}.admin_devices set admin_id = $2 where id = $1`, [
        device.id,
        other.adminId,
      ]),
    ).rejects.toThrow(/cannot change/);
  });

  it("removing an admin removes their phones", async () => {
    const leaving = await verifiedAdmin(sql, keys, schema, "phoneleaving", users);
    const device = await register(leaving, installHash(), { name: "Theirs" });
    await sql.unsafe(`update ${schema}.admins set status = 'removed' where id = $1`, [
      leaving.adminId,
    ]);
    const [row] = await sql.unsafe<{ removed: boolean }[]>(
      `select removed_at is not null as removed from ${schema}.admin_devices where id = $1`,
      [device.id],
    );
    expect(row?.removed).toBe(true);
  });
});

describe("access", () => {
  it("admins see the team's phones but never install hashes or push tokens", async () => {
    await register(await freshAdmin(), installHash(), { name: "Visible", token: pushToken() });
    const names = await asAdmin(sql, owner, (tx) =>
      tx.unsafe<{ name: string }[]>(`select name from ${schema}.admin_devices`),
    );
    expect(names.map((r) => r.name)).toContain("Visible");
    for (const column of ["install_hash", "push_token"]) {
      await expect(
        asAdmin(sql, owner, (tx) => tx.unsafe(`select ${column} from ${schema}.admin_devices`)),
      ).rejects.toThrow(/permission denied/);
    }
  });

  it("admins cannot write phones or notification choices directly", async () => {
    const attempts = [
      `insert into ${schema}.admin_devices (admin_id, name, app_version, install_hash)
       values ('${owner.adminId}', 'Sneaky', '1.0.0', '${installHash()}')`,
      `update ${schema}.admin_devices set lock_after_minutes = 15`,
      `insert into ${schema}.notification_prefs (admin_id) values ('${owner.adminId}')`,
    ];
    for (const statement of attempts) {
      await expect(asAdmin(sql, owner, (tx) => tx.unsafe(statement))).rejects.toThrow(
        /permission denied/,
      );
    }
  });

  it("each admin reads only their own notification choices", async () => {
    await asServiceRole(sql, (tx) =>
      tx.unsafe(
        `insert into ${schema}.notification_prefs (admin_id, daily_summary)
         values ($1, true), ($2, false)`,
        [owner.adminId, other.adminId],
      ),
    );
    const rows = await asAdmin(sql, owner, (tx: TransactionSql) =>
      tx.unsafe<{ admin_id: string; daily_summary: boolean }[]>(
        `select admin_id, daily_summary from ${schema}.notification_prefs`,
      ),
    );
    expect(rows).toEqual([{ admin_id: owner.adminId, daily_summary: true }]);
  });

  it("signed-in users who are not admins, and anonymous callers, get nothing", async () => {
    await expect(
      asUser(sql, randomUUID(), (tx) => tx.unsafe(`select id from ${schema}.admin_devices`)),
    ).resolves.toEqual([]);
    await expect(
      asUser(sql, null, (tx) => tx.unsafe(`select id from ${schema}.admin_devices`)),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("activity log", () => {
  it("records set-up, lock time and removal, without secrets or routine updates", async () => {
    const phone = await freshAdmin();
    const device = await register(phone, installHash(), { name: "Logged", token: pushToken() });
    await register(phone, await hashOf(device.id), { version: "1.0.9" });
    await asServiceRole(sql, (tx) =>
      tx.unsafe(`update ${schema}.admin_devices set lock_after_minutes = 5 where id = $1`, [
        device.id,
      ]),
    );
    const entries = await sql.unsafe<{ area: string; summary: string; after: object | null }[]>(
      `select area, summary, after from ${schema}.audit_events
       where table_name = 'admin_devices' and record_id = $1 order by seq`,
      [device.id],
    );
    expect(entries.map((e) => e.area)).toEqual(["team", "team"]);
    expect(entries[0]?.summary).toMatch(/phone/i);
    for (const entry of entries) {
      expect(entry.after).not.toHaveProperty("install_hash");
      expect(entry.after).not.toHaveProperty("push_token");
    }
  });
});

async function hashOf(deviceId: string): Promise<string> {
  const [row] = await sql.unsafe<{ install_hash: string }[]>(
    `select install_hash from ${schema}.admin_devices where id = $1`,
    [deviceId],
  );
  if (!row) throw new Error("device not found");
  return row.install_hash;
}
