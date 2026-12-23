// Corex Loyalty rules (docs/loyalty-plan.md, LOY-01 to LOY-13) against the local database.
import { createHash, randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migrateSchema } from "../src/migrations.ts";
import {
  asUser,
  createTestUser,
  deleteTestUsers,
  dropSchemas,
  localKeys,
  testDb,
  testEmail,
  uniqueSchema,
} from "./helpers.ts";

const sql = testDb();
const keys = localKeys();
const s = uniqueSchema("loy");
const other = uniqueSchema("loy");
const users = {} as Record<"owner" | "manager" | "waiter" | "waiter2" | "outsider", string>;

type Snapshot = {
  id: string;
  name: string;
  code: string;
  invite_code: string;
  stamps: number;
  card_size: number;
  today: string;
  can_stamp_today: boolean;
  rewards: {
    id: string;
    kind: string;
    percent: number;
    code: string;
    source: string;
    valid_until: string;
  }[];
};
type Saved = {
  visit_no: number;
  discount_minor: number;
  to_pay_minor: number;
  completed: boolean;
  repeated: boolean;
};

const hash = (text: string) => createHash("sha256").update(text).digest("hex");
let phones = 0;
const newPhone = () => `+23177${String(1_000_000 + phones++)}`;

const CARD = JSON.stringify([
  { visit_no: 5, kind: "percent", percent: 50, max_minor: 1500 },
  { visit_no: 10, kind: "percent", percent: 90, max_minor: 2500 },
]);

async function saveCard(
  rewards = CARD,
  options: { size?: number; perDay?: number; referral?: string } = {},
) {
  await asUser(sql, users.owner, (tx) =>
    tx.unsafe(`select ${s}.save_program($1, 500, $2, 30, 'Free dessert', $3, $4::text::jsonb)`, [
      options.size ?? 10,
      options.perDay ?? 1,
      options.referral ?? "Free drink",
      rewards,
    ]),
  );
}

/** A guest who joined on their own phone; returns the id and the phone's secret. */
async function join(
  options: { friend?: string; phone?: string; month?: number; consent?: boolean } = {},
) {
  const secret = randomUUID();
  const phone = options.phone ?? newPhone();
  const [row] = await sql.unsafe<{ ok: boolean }[]>(
    `select ${s}.guest_join('Mary Kollie', $1, $2, $3, null, $4, $5) as ok`,
    [phone, options.month ?? null, options.consent ?? true, options.friend ?? null, hash(secret)],
  );
  const snapshot = row?.ok ? await state(secret) : null;
  return {
    ok: row?.ok ?? false,
    secret,
    phone,
    id: snapshot?.id ?? "",
    code: snapshot?.code ?? "",
    invite: snapshot?.invite_code ?? "",
  };
}

async function state(secret: string): Promise<Snapshot | null> {
  const [row] = await sql.unsafe<{ v: Snapshot | null }[]>(`select ${s}.guest_state($1) as v`, [
    hash(secret),
  ]);
  return row?.v ?? null;
}

async function visit(
  tx: TransactionSql,
  guest: string,
  options: { bill?: number; reward?: string | null; date?: string | null; id?: string } = {},
): Promise<Saved> {
  const [row] = await tx.unsafe<{ v: Saved }[]>(
    `select ${s}.record_visit($1, $2, $3, $4, $5) as v`,
    [
      options.id ?? randomUUID(),
      guest,
      options.bill ?? 1400,
      options.reward ?? null,
      options.date ?? null,
    ],
  );
  if (!row) throw new Error("no visit");
  return row.v;
}

const stamp = (guest: string, options?: Parameters<typeof visit>[2]) =>
  asUser(sql, users.waiter, (tx) => visit(tx, guest, options));

/** Moves a guest's history back, as if days had passed. */
async function daysPass(guest: string, days: number) {
  await sql.unsafe(`update ${s}.visits set date = date - $2::int where guest_id = $1`, [
    guest,
    days,
  ]);
  await sql.unsafe(
    `update ${s}.rewards set valid_from = valid_from - $2::int, valid_until = valid_until - $2::int where guest_id = $1`,
    [guest, days],
  );
  await sql.unsafe(
    `update ${s}.messages set created_at = created_at - make_interval(days => $2::int) where guest_id = $1`,
    [guest, days],
  );
}

async function stamps(guest: string, count: number) {
  for (let i = 0; i < count; i++) {
    await stamp(guest);
    await daysPass(guest, 1);
  }
}

beforeAll(async () => {
  await migrateSchema(sql, s, "loyalty");
  await migrateSchema(sql, other, "loyalty");
  await sql.unsafe(`insert into ${s}.settings (org_name) values ('Test Restaurant')`);
  await sql.unsafe(`insert into ${other}.settings (org_name) values ('Other Restaurant')`);
  for (const role of ["owner", "manager", "waiter", "waiter2", "outsider"] as const) {
    users[role] = await createTestUser(keys, testEmail(`loy-${role}`), "Test@2026pass");
  }
  for (const [user, role] of [
    ["owner", "owner"],
    ["manager", "manager"],
    ["waiter", "waiter"],
    ["waiter2", "waiter"],
  ] as const) {
    await sql.unsafe(
      `insert into ${s}.memberships (user_id, role, display_name) values ($1, $2, $3)`,
      [users[user], role, user],
    );
  }
  await sql.unsafe(
    `insert into ${other}.memberships (user_id, role, display_name) values ($1, 'owner', 'Other')`,
    [users.outsider],
  );
});

afterAll(async () => {
  await dropSchemas(sql, s, other);
  await deleteTestUsers(keys, ...Object.values(users));
  await sql.end();
});

beforeEach(() => saveCard());

describe("stamps", () => {
  it("LOY-01 keeps who added the stamp, and only staff can", async () => {
    const guest = await join();
    expect(await stamp(guest.id)).toMatchObject({ visit_no: 1, discount_minor: 0 });
    const [row] = await sql.unsafe<{ staff_id: string }[]>(
      `select staff_id from ${s}.visits where guest_id = $1`,
      [guest.id],
    );
    expect(row?.staff_id).toBe(users.waiter);
    await expect(asUser(sql, users.outsider, (tx) => visit(tx, guest.id))).rejects.toThrow(/role/);
    await expect(
      asUser(sql, users.waiter, (tx) =>
        tx.unsafe(
          `insert into ${s}.visits (guest_id, card_id, visit_no, date, bill_minor, staff_id)
           select guest_id, card_id, 2, date, 1000, staff_id from ${s}.visits where guest_id = $1`,
          [guest.id],
        ),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("LOY-02 gives one stamp a day, also when two waiters press at once", async () => {
    const guest = await join();
    const results = await Promise.allSettled([
      stamp(guest.id),
      asUser(sql, users.waiter2, (tx) => visit(tx, guest.id)),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await expect(stamp(guest.id)).rejects.toThrow(/already has the stamp/);
    expect(await state(guest.secret)).toMatchObject({ stamps: 1, can_stamp_today: false });
    // The open page knows which version it shows, so it notices the very next change.
    const [version] = await sql.unsafe<{ v: string }[]>(`select ${s}.guest_version($1) as v`, [
      hash(guest.secret),
    ]);
    expect(await state(guest.secret)).toMatchObject({ version: version?.v });
    await daysPass(guest.id, 1);
    expect(await stamp(guest.id)).toMatchObject({ visit_no: 2 });
  });

  it("LOY-02 allows two a day when the owner says so", async () => {
    await saveCard(CARD, { perDay: 2 });
    const guest = await join();
    await stamp(guest.id);
    expect(await stamp(guest.id)).toMatchObject({ visit_no: 2 });
    await expect(stamp(guest.id)).rejects.toThrow(/already has the stamp/);
  });

  it("LOY-03 refuses a bill below the smallest amount", async () => {
    const guest = await join();
    await expect(stamp(guest.id, { bill: 499 })).rejects.toThrow(/smallest bill/);
    await expect(stamp(guest.id, { bill: -1 })).rejects.toThrow(/bill amount/);
    expect(await stamp(guest.id, { bill: 500 })).toMatchObject({ visit_no: 1 });
  });

  it("saves the same visit once, and accepts one up to two days late", async () => {
    const guest = await join();
    const id = randomUUID();
    await stamp(guest.id, { id });
    expect(await stamp(guest.id, { id })).toMatchObject({ visit_no: 1, repeated: true });
    const today = (await state(guest.secret))?.today ?? "";
    const back = (n: number) =>
      new Date(Date.parse(today) - n * 86_400_000).toISOString().slice(0, 10);
    expect(await stamp(guest.id, { date: back(2) })).toMatchObject({ visit_no: 2 });
    await expect(stamp(guest.id, { date: back(3) })).rejects.toThrow(/two days late/);
    await expect(stamp(guest.id, { date: back(-1) })).rejects.toThrow(/two days late/);
  });
});

describe("rewards", () => {
  it("LOY-04 gives 50% off the 5th and 90% off the 10th, within the owner's limit", async () => {
    const guest = await join();
    await stamps(guest.id, 4);
    const fifth = (await state(guest.secret))?.rewards[0];
    expect(fifth).toMatchObject({ kind: "percent", percent: 50, source: "card" });
    expect(await stamp(guest.id, { bill: 2400, reward: fifth?.id })).toMatchObject({
      visit_no: 5,
      discount_minor: 1200,
      to_pay_minor: 1200,
      completed: false,
    });
    await daysPass(guest.id, 1);
    await stamps(guest.id, 4);
    const tenth = (await state(guest.secret))?.rewards[0];
    expect(tenth?.percent).toBe(90);
    expect(await stamp(guest.id, { bill: 20_000, reward: tenth?.id })).toMatchObject({
      visit_no: 10,
      discount_minor: 2500,
      completed: true,
    });
    // A new card starts by itself.
    expect(await state(guest.secret)).toMatchObject({ stamps: 0, rewards: [] });
    await daysPass(guest.id, 1);
    expect(await stamp(guest.id)).toMatchObject({ visit_no: 1 });
  });

  it("LOY-05 works once, for its own guest, and until its last day", async () => {
    const guest = await join();
    const stranger = await join();
    await stamps(guest.id, 4);
    const reward = (await state(guest.secret))?.rewards[0]?.id;
    await expect(stamp(stranger.id, { reward })).rejects.toThrow(/someone else/);
    await stamp(guest.id, { reward });
    await daysPass(guest.id, 1);
    await expect(stamp(guest.id, { reward })).rejects.toThrow(/already used/);

    const late = await join();
    await stamps(late.id, 4);
    const expiring = (await state(late.secret))?.rewards[0]?.id;
    await daysPass(late.id, 30);
    expect((await state(late.secret))?.rewards).toEqual([]);
    await expect(stamp(late.id, { reward: expiring })).rejects.toThrow(/not valid/);
    expect(await stamp(late.id)).toMatchObject({ visit_no: 5, discount_minor: 0 });
  });

  it("LOY-06 keeps the rewards of a card that was started before a change", async () => {
    const guest = await join();
    await stamp(guest.id);
    await daysPass(guest.id, 1);
    await saveCard(JSON.stringify([{ visit_no: 3, kind: "item", item: "Free juice" }]), {
      size: 6,
    });
    expect(await state(guest.secret)).toMatchObject({ card_size: 10 });
    const fresh = await join();
    expect(await state(fresh.secret)).toMatchObject({ card_size: 6 });
    await stamps(fresh.id, 2);
    expect((await state(fresh.secret))?.rewards[0]).toMatchObject({
      kind: "item",
      item: "Free juice",
    });
  });

  it("checks the card the owner saves", async () => {
    await expect(saveCard("[]")).rejects.toThrow(/at least one/);
    await expect(
      saveCard(JSON.stringify([{ visit_no: 11, kind: "percent", percent: 10 }])),
    ).rejects.toThrow(/visit of the card/);
    await expect(
      saveCard(JSON.stringify([{ visit_no: 3, kind: "percent", percent: 101 }])),
    ).rejects.toThrow();
    for (const who of ["manager", "waiter"] as const) {
      await expect(
        asUser(sql, users[who], (tx) =>
          tx.unsafe(`select ${s}.save_program(10, 0, 1, 30, null, null, $1::text::jsonb)`, [CARD]),
        ),
      ).rejects.toThrow(/Only the owner/);
    }
  });

  it("gives the birthday treat in and just before the month, once a year, to guests who came", async () => {
    const [now] = await sql.unsafe<{ month: number }[]>(
      `select extract(month from ${s}.today())::int as month`,
    );
    const guest = await join({ month: now?.month });
    expect((await state(guest.secret))?.rewards).toEqual([]);
    await stamp(guest.id);
    const treat = (await state(guest.secret))?.rewards.find((r) => r.source === "birthday");
    expect(treat).toMatchObject({ kind: "item", item: "Free dessert" });
    const use = () =>
      asUser(sql, users.waiter, (tx) => tx.unsafe(`select ${s}.use_reward($1)`, [treat?.id ?? ""]));
    await use();
    await expect(use()).rejects.toThrow(/already used/);
    expect((await state(guest.secret))?.rewards).toEqual([]);
    const later = await join({ month: (((now?.month ?? 1) + 5) % 12) + 1 });
    await stamp(later.id);
    expect((await state(later.secret))?.rewards).toEqual([]);
  });

  it("thanks the guest who invited a friend after the friend's first stamp, five times at most", async () => {
    const guest = await join();
    for (let i = 0; i < 6; i++) {
      const friend = await join({ friend: guest.invite });
      expect(friend.ok).toBe(true);
      await stamp(friend.id);
    }
    const thanks = (await state(guest.secret))?.rewards.filter((r) => r.source === "referral");
    expect(thanks).toHaveLength(5);
  });
});

describe("mistakes", () => {
  const cancel = (user: string, id: string, reason = "Wrong guest") =>
    asUser(sql, user, (tx) => tx.unsafe(`select ${s}.void_visit($1, $2)`, [id, reason]));
  const latest = async (guest: string) => {
    const [row] = await sql.unsafe<{ id: string }[]>(
      `select id from ${s}.visits where guest_id = $1 and status = 'posted' order by created_at desc limit 1`,
      [guest],
    );
    return row?.id ?? "";
  };

  it("LOY-07 cancels the latest stamp with a reason and puts the reward back", async () => {
    const guest = await join();
    await stamps(guest.id, 4);
    const fourth = await latest(guest.id);
    const reward = (await state(guest.secret))?.rewards[0]?.id;
    await stamp(guest.id, { bill: 2000, reward });
    await expect(cancel(users.manager, fourth)).rejects.toThrow(/latest/);
    const fifth = await latest(guest.id);
    await expect(cancel(users.waiter, fifth, " ")).rejects.toThrow(/why/);
    await expect(cancel(users.waiter2, fifth)).rejects.toThrow(/Ask the owner/);
    await cancel(users.waiter, fifth);
    expect(await state(guest.secret)).toMatchObject({ stamps: 4, rewards: [{ id: reward }] });
    await cancel(users.manager, fourth);
    expect(await state(guest.secret)).toMatchObject({ stamps: 3, rewards: [] });
    await stamp(guest.id);
    expect((await state(guest.secret))?.rewards).toHaveLength(1);
    await expect(
      asUser(sql, users.owner, (tx) =>
        tx.unsafe(`delete from ${s}.visits where guest_id = $1`, [guest.id]),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("reopens a full card", async () => {
    await saveCard(JSON.stringify([{ visit_no: 2, kind: "amount", amount_minor: 300 }]), {
      size: 2,
    });
    const guest = await join();
    await stamps(guest.id, 2);
    expect(await state(guest.secret)).toMatchObject({ stamps: 0 });
    await cancel(users.owner, await latest(guest.id));
    expect(await state(guest.secret)).toMatchObject({ stamps: 1, card_size: 2 });
  });

  it("reopens a full card when the first stamp of the next card was a mistake too", async () => {
    await saveCard(JSON.stringify([{ visit_no: 2, kind: "amount", amount_minor: 300 }]), {
      size: 2,
      perDay: 3,
    });
    const guest = await join();
    for (let i = 0; i < 3; i++) await stamp(guest.id);
    expect(await state(guest.secret)).toMatchObject({ stamps: 1 });
    await cancel(users.owner, await latest(guest.id));
    await cancel(users.owner, await latest(guest.id));
    expect(await state(guest.secret)).toMatchObject({ stamps: 1, rewards: [{ visit_no: 2 }] });
    // The card goes on as usual, and the next one starts after it.
    await stamp(guest.id);
    await stamp(guest.id);
    expect(await state(guest.secret)).toMatchObject({ stamps: 1 });
  });

  it("keeps the thank-you for an invitation when the friend's stamp is added again", async () => {
    await saveCard(CARD);
    const guest = await join();
    const friend = await join({ friend: guest.invite });
    await stamp(friend.id);
    expect((await state(guest.secret))?.rewards).toHaveLength(1);
    await cancel(users.owner, await latest(friend.id), "Wrong bill");
    expect((await state(guest.secret))?.rewards).toEqual([]);
    await stamp(friend.id);
    expect((await state(guest.secret))?.rewards).toMatchObject([{ source: "referral" }]);
  });
});

describe("guests", () => {
  it("LOY-08 never opens a card from a phone number, and a link works once", async () => {
    const guest = await join();
    await stamp(guest.id);
    const thief = await join({ phone: guest.phone });
    expect(thief.ok).toBe(false);
    expect(await state(thief.secret)).toBeNull();

    const link = randomUUID();
    await asUser(sql, users.waiter, (tx) =>
      tx.unsafe(`select ${s}.create_guest_link($1, $2)`, [guest.id, hash(link)]),
    );
    const open = async (device: string) => {
      const [row] = await sql.unsafe<{ ok: boolean }[]>(
        `select ${s}.guest_open_link($1, $2) as ok`,
        [hash(link), hash(device)],
      );
      return row?.ok;
    };
    const newPhoneSecret = randomUUID();
    expect(await open(newPhoneSecret)).toBe(true);
    expect(await state(newPhoneSecret)).toMatchObject({ id: guest.id, stamps: 1 });
    // The lost or old phone stops working, and the link is finished.
    expect(await state(guest.secret)).toBeNull();
    expect(await open(randomUUID())).toBe(false);
  });

  it("refuses a link after ten minutes", async () => {
    const guest = await join();
    await asUser(sql, users.waiter, (tx) =>
      tx.unsafe(`select ${s}.create_guest_link($1, $2)`, [guest.id, hash("old")]),
    );
    await sql.unsafe(`update ${s}.guest_links set expires_at = now() - interval '1 second'`);
    const [row] = await sql.unsafe<{ ok: boolean }[]>(`select ${s}.guest_open_link($1, $2) as ok`, [
      hash("old"),
      hash("device"),
    ]);
    expect(row?.ok).toBe(false);
  });

  it("LOY-11 lets a waiter find one guest but not list guests or see numbers", async () => {
    const guest = await join();
    await asUser(sql, users.waiter, async (tx) => {
      for (const text of [guest.code.toLowerCase(), guest.phone]) {
        const [found] = await tx.unsafe<{ v: Snapshot }[]>(`select ${s}.find_guest($1) as v`, [
          text,
        ]);
        expect(found?.v.id).toBe(guest.id);
        expect(JSON.stringify(found?.v)).not.toContain(guest.phone);
      }
      const [none] = await tx.unsafe<{ v: null }[]>(`select ${s}.find_guest('Mary') as v`);
      expect(none?.v).toBeNull();
      for (const table of ["guests", "visits", "rewards", "messages", "ratings", "cards"]) {
        expect(await tx.unsafe(`select * from ${s}.${table}`)).toHaveLength(0);
      }
    });
    await expect(
      asUser(sql, users.waiter, (tx) => tx.unsafe(`select ${s}.dashboard()`)),
    ).rejects.toThrow(/role/);
    await expect(
      asUser(sql, users.waiter, (tx) => tx.unsafe(`select ${s}.erase_guest($1)`, [guest.id])),
    ).rejects.toThrow(/role/);
  });

  it("LOY-13 keeps businesses apart, and the guest functions away from signed-in users", async () => {
    const guest = await join();
    await asUser(sql, users.outsider, async (tx) => {
      expect(await tx.unsafe(`select * from ${s}.guests`)).toHaveLength(0);
    });
    await expect(
      asUser(sql, users.outsider, (tx) => tx.unsafe(`select ${s}.find_guest($1)`, [guest.code])),
    ).rejects.toThrow(/role/);
    for (const call of [
      `guest_state('${hash(guest.secret)}')`,
      `guest_stop_messages('${randomUUID()}')`,
      `guest_welcome(null, null)`,
      `messages_due_rows()`,
      `guest_snapshot('${guest.id}')`,
      `new_code('Mary')`,
    ]) {
      await expect(
        asUser(sql, users.owner, (tx) => tx.unsafe(`select ${s}.${call}`)),
      ).rejects.toThrow(/permission denied/);
      await expect(
        sql.begin(async (tx) => {
          await tx.unsafe("set local role anon");
          await tx.unsafe(`select ${s}.${call}`);
        }),
      ).rejects.toThrow(/permission denied/);
    }
    for (const table of ["guest_devices", "guest_links", "codes", "guest_limits"]) {
      await expect(
        asUser(sql, users.owner, (tx) => tx.unsafe(`select * from ${s}.${table}`)),
      ).rejects.toThrow(/permission denied/);
    }
  });

  it("never gives two people the same code, even when many join at once", async () => {
    const made = await Promise.all(Array.from({ length: 40 }, () => join()));
    expect(new Set(made.map((g) => g.code)).size).toBe(40);
    expect(made[0]?.code).toMatch(/^MK-[A-Z0-9]{4}$/);
  });

  it("removes a guest's details everywhere, also from the activity log", async () => {
    const guest = await join();
    await stamps(guest.id, 4);
    await sql.unsafe(`select ${s}.guest_rate($1, 2, 'Private words')`, [hash(guest.secret)]);
    await asUser(sql, users.owner, (tx) => tx.unsafe(`select ${s}.erase_guest($1)`, [guest.id]));
    expect(await state(guest.secret)).toBeNull();
    const [dump] = await sql.unsafe<{ text: string }[]>(
      `select concat((select jsonb_agg(g) from ${s}.guests g where id = $1),
        (select jsonb_agg(r) from ${s}.ratings r where guest_id = $1),
        (select jsonb_agg(e) from ${s}.audit_events e)) as text`,
      [guest.id],
    );
    expect(dump?.text).not.toContain(guest.phone);
    expect(dump?.text).not.toContain("Private words");
    expect(dump?.text).not.toContain("Mary Kollie");
    // The number can join again as a new guest.
    expect((await join({ phone: guest.phone })).ok).toBe(true);
  });
});

describe("messages", () => {
  type Due = { guest_id: string; kind: string; reward_id: string | null; percent: number | null };
  const due = async (guest: string) =>
    asUser(sql, users.manager, async (tx) =>
      (await tx.unsafe<Due[]>(`select * from ${s}.messages_due()`)).filter(
        (d) => d.guest_id === guest,
      ),
    );
  const log = (d: Due | undefined, status = "sent") =>
    asUser(sql, users.manager, (tx) =>
      tx.unsafe(`select ${s}.log_message($1, $2, $3, 'Hello', $4)`, [
        d?.guest_id ?? "",
        d?.kind ?? "",
        d?.reward_id ?? null,
        status,
      ]),
    );

  it("LOY-09 writes only to guests who agreed, once a week, and stops when asked", async () => {
    const guest = await join();
    const silent = await join({ consent: false });
    await stamps(guest.id, 4);
    await stamps(silent.id, 4);
    expect(await due(silent.id)).toEqual([]);
    const [first] = await due(guest.id);
    expect(first).toMatchObject({ kind: "reward", percent: 50 });
    await log(first);
    await expect(log(first)).rejects.toThrow(/already sent/);
    expect(await due(guest.id)).toEqual([]);

    await daysPass(guest.id, 25);
    const [missed] = await due(guest.id);
    expect(missed).toMatchObject({ kind: "miss_you", reward_id: null });
    const [row] = await sql.unsafe<{ stop_token: string }[]>(
      `select stop_token from ${s}.guests where id = $1`,
      [guest.id],
    );
    await sql.unsafe(`select ${s}.guest_stop_messages($1)`, [row?.stop_token ?? ""]);
    expect(await due(guest.id)).toEqual([]);
    await expect(log(missed)).rejects.toThrow(/no longer wants/);
  });

  it("puts a message back that was opened but not sent, and never a text message", async () => {
    const guest = await join();
    await stamps(guest.id, 4);
    const [first] = await due(guest.id);
    const [logged] = await log(first);
    const id = String((logged as { log_message?: unknown } | undefined)?.log_message);
    const back = (user: string) =>
      asUser(sql, user, (tx) => tx.unsafe(`select ${s}.put_message_back($1)`, [id]));
    await expect(back(users.waiter)).rejects.toThrow(/role/);
    await back(users.manager);
    expect(await due(guest.id)).toHaveLength(1);
    await expect(back(users.manager)).rejects.toThrow(/no longer/);
    await sql.unsafe(`update ${s}.messages set status = 'sent', channel = 'sms' where id = $1`, [
      id,
    ]);
    await expect(back(users.manager)).rejects.toThrow(/no longer/);
  });

  it("lets a guest rate after a visit only", async () => {
    const guest = await join();
    const rate = async () => {
      const [row] = await sql.unsafe<{ ok: boolean }[]>(`select ${s}.guest_rate($1, 5, '') as ok`, [
        hash(guest.secret),
      ]);
      return row?.ok;
    };
    expect(await rate()).toBe(false);
    await stamp(guest.id);
    expect(await rate()).toBe(true);
  });

  it("does not accept a guest's counter code as an invitation", async () => {
    const guest = await join();
    const friend = await join({ friend: guest.code });
    const [row] = await sql.unsafe<{ referred_by: string | null }[]>(
      `select referred_by from ${s}.guests where id = $1`,
      [friend.id],
    );
    expect(row?.referred_by).toBeNull();
  });
});

describe("public pages", () => {
  it("counts against a limit and starts again after the window", async () => {
    const hit = async () => {
      const [row] = await sql.unsafe<{ ok: boolean }[]>(
        `select ${s}.guest_limit_hit('k', 2, 60) as ok`,
      );
      return row?.ok;
    };
    expect([await hit(), await hit(), await hit()]).toEqual([true, true, false]);
    await sql.unsafe(`update ${s}.guest_limits set window_start = now() - interval '2 minutes'`);
    expect(await hit()).toBe(true);
  });

  it("stops live AI answers at the month's limit", async () => {
    const ask = async (limit: number) => {
      const [row] = await sql.unsafe<{ ok: boolean }[]>(`select ${s}.assistant_allowed($1) as ok`, [
        limit,
      ]);
      return row?.ok;
    };
    expect([await ask(0), await ask(2), await ask(2), await ask(2)]).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });

  it("shows the owner the totals", async () => {
    const [row] = await asUser(sql, users.owner, (tx) =>
      tx.unsafe<{ v: Record<string, unknown> }[]>(`select ${s}.dashboard() as v`),
    );
    expect(row?.v.days).toHaveLength(7);
    expect(Array.isArray(row?.v.rewards_month)).toBe(true);
  });

  it("lists guests and used rewards for managers only (LOY-11)", async () => {
    const list = (user: string, view: string) =>
      asUser(sql, user, (tx) => tx.unsafe(`select * from ${s}.${view}`));
    expect((await list(users.manager, "guest_list")).length).toBeGreaterThan(0);
    expect((await list(users.manager, "rewards_used")).length).toBeGreaterThan(0);
    expect(await list(users.waiter, "guest_list")).toHaveLength(0);
    expect(await list(users.waiter, "rewards_used")).toHaveLength(0);
  });
});
