// Free accounts of Corex Tools (docs/tools-plan.md): what is stored, who can reach it, the
// limits on codes, and that deleting really deletes (ACC-01 to ACC-09).
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migrateSchema } from "../src/migrations.ts";
import { asAdmin, asServiceRole, type TestAdmin, verifiedAdmin } from "./admin-helpers.ts";
import {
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
const schema = uniqueSchema("tools");
const users: string[] = [];
const TABLES = ["tools_people", "tools_phones", "tools_codes"];
type Row = Record<string, unknown>;
type Answer = { state: string; person?: Row };
let admin: TestAdmin;
let outsider = "";

const hash = () => randomBytes(32).toString("hex");
const filled = (query: string) => query.replaceAll("$S", schema);
const server = (query: string, params: unknown[] = []) =>
  asServiceRole(sql, (tx) => tx.unsafe<Row[]>(filled(query), params as never[]));
const owner = (query: string, params: unknown[] = []) =>
  sql.unsafe<Row[]>(filled(query), params as never[]);

const VISITOR = hash();
async function ask(address: string, code: string, visitor = hash()): Promise<unknown> {
  const [row] = await server("select $S.tools_start_code($1, $2, $3) as r", [
    address,
    visitor,
    code,
  ]);
  return row?.r;
}

type SignIn = {
  email: string;
  address: string;
  code: string;
  phone?: string;
  name?: string | null;
  news?: boolean;
  tool?: string | null;
  shared?: boolean;
};
async function signIn(o: SignIn): Promise<Answer> {
  const [row] = await server("select $S.tools_sign_in($1, $2, $3, $4, $5, $6, $7, $8) as r", [
    o.email,
    o.address,
    o.code,
    o.phone ?? hash(),
    o.name ?? null,
    o.news ?? false,
    o.tool ?? null,
    o.shared ?? false,
  ]);
  return row?.r as Answer;
}

/** A new account with one signed-in phone. */
async function account(label: string, more: Partial<SignIn> = {}) {
  const email = `${label}@example.com`;
  const address = hash();
  const phone = hash();
  const code = hash();
  expect(await ask(address, code)).toBe("send");
  const answer = await signIn({ email, address, code, phone, name: "Musu Kollie", ...more });
  expect(answer.state).toBe("in");
  const [row] = await owner("select id, stop_code from $S.tools_people where email = $1", [email]);
  return { email, address, phone, id: row?.id as string, stop: row?.stop_code as string };
}
const me = async (phone: string) =>
  ((await server("select $S.tools_me($1) as r", [phone]))[0]?.r ?? null) as Row | null;
/** The last code was sent long enough ago for the next one. */
const waited = (address: string) =>
  owner(
    "update $S.tools_codes set sent_at = now() - interval '61 seconds' where address_hash = $1",
    [address],
  );

beforeAll(async () => {
  await migrateSchema(sql, schema, "admin");
  admin = await verifiedAdmin(sql, keys, schema, "tools", users);
  outsider = await createTestUser(keys, testEmail("tools-outsider"), "Outsider-Test-2026!");
  users.push(outsider);
});

// Every test starts with the codes of a whole day.
beforeEach(() => owner("delete from $S.rate_limits"));

afterAll(async () => {
  await dropSchemas(sql, schema);
  await deleteTestUsers(keys, ...users);
  await sql.end();
});

describe("ACC-01: what is stored", () => {
  it("has a place for the name, address, answer, dates and first tool, and nothing else", async () => {
    const rows = await sql<{ t: string; c: string }[]>`
      select table_name as t, column_name as c from information_schema.columns
      where table_schema = ${schema} and table_name like 'tools\_%' order by 1, 2`;
    const columns = Object.fromEntries(
      TABLES.map((t) => [t, rows.filter((r) => r.t === t).map((r) => r.c)]),
    );
    expect(new Set(rows.map((r) => r.t))).toEqual(new Set(TABLES));
    expect(columns).toEqual({
      tools_people: [
        "created_at",
        "email",
        "first_tool",
        "id",
        "last_seen_at",
        "name",
        "news",
        "news_at",
        "stop_code",
        "warned_at",
      ],
      tools_phones: [
        "created_at",
        "expires_at",
        "last_seen_at",
        "person_id",
        "shared",
        "token_hash",
      ],
      tools_codes: ["address_hash", "code_hash", "expires_at", "sent_at", "tries"],
    });
  });

  it("keeps the answer about news, which is no unless somebody said yes", async () => {
    const quiet = await account("quiet", { tool: "qr" });
    expect(await me(quiet.phone)).toMatchObject({ news: false, firstTool: "qr" });
    const keen = await account("keen", { news: true });
    expect(await me(keen.phone)).toMatchObject({ news: true, name: "Musu Kollie" });
  });
});

describe("ACC-02: who can reach the accounts", () => {
  const calls = () => [
    `tools_start_code('${hash()}', '${hash()}', '${hash()}')`,
    `tools_forget_code('${hash()}', '${hash()}')`,
    `tools_sign_in('a@example.com', '${hash()}', '${hash()}', '${hash()}')`,
    `tools_me('${hash()}')`,
    `tools_share('${hash()}')`,
    `tools_change('${hash()}', 'Name', true)`,
    `tools_change_email('${hash()}', 'a@example.com', '${hash()}', '${hash()}')`,
    `tools_sign_out('${hash()}')`,
    `tools_delete('${hash()}')`,
    `tools_stop_news('${randomUUID()}')`,
    "tools_unused(5)",
    `tools_warned('${randomUUID()}')`,
    "tools_clean_up()",
  ];

  it("gives a visitor no table and no function", async () => {
    const visitor = (query: string) =>
      sql.begin(async (tx) => {
        await tx.unsafe("set local role anon");
        await tx.unsafe(query);
      });
    for (const table of TABLES)
      await expect(visitor(`select * from ${schema}.${table}`), table).rejects.toThrow(
        /permission denied/,
      );
    for (const call of [...calls(), `tools_remove_person('${randomUUID()}')`])
      await expect(visitor(`select ${schema}.${call}`), call).rejects.toThrow(/permission denied/);
  });

  it("gives a signed-in account that is not an admin nothing, and an admin only the list", async () => {
    const person = await account("reach");
    const strangers = [
      { who: { userId: outsider, sessionId: randomUUID() }, name: "outsider" },
      { who: { ...admin, sessionId: randomUUID() }, name: "admin before the code" },
    ];
    for (const { who, name } of strangers) {
      const rows = await asAdmin(sql, who, (tx) =>
        tx.unsafe(`select * from ${schema}.tools_people`),
      );
      expect(rows, name).toHaveLength(0);
      await expect(
        asAdmin(sql, who, (tx) =>
          tx.unsafe(`select ${schema}.tools_remove_person('${person.id}')`),
        ),
        name,
      ).rejects.toThrow(/permission/);
    }
    const seen = await asAdmin(sql, admin, (tx) =>
      tx.unsafe(`select email from ${schema}.tools_people where id = '${person.id}'`),
    );
    expect(seen).toEqual([{ email: person.email }]);
    for (const query of [
      `select * from ${schema}.tools_phones`,
      `select * from ${schema}.tools_codes`,
      `insert into ${schema}.tools_people (email, name) values ('b@example.com', 'B')`,
      `update ${schema}.tools_people set news = true`,
      `delete from ${schema}.tools_people`,
      ...calls().map((call) => `select ${schema}.${call}`),
    ])
      await expect(
        asAdmin(sql, admin, (tx) => tx.unsafe(query)),
        query,
      ).rejects.toThrow(/permission denied/);
    expect(await me(person.phone)).not.toBeNull();
  });

  it("gives the server the functions, not the tables", async () => {
    for (const table of TABLES)
      await expect(server(`select * from $S.${table}`), table).rejects.toThrow(/permission denied/);
    await expect(server(`select $S.tools_try_code('${hash()}', '${hash()}')`)).rejects.toThrow(
      /permission denied/,
    );
  });

  it("makes no user in Supabase Auth", async () => {
    const person = await account("nouser");
    const rows = await sql`select 1 from auth.users where email = ${person.email}`;
    expect(rows).toHaveLength(0);
  });
});

describe("ACC-03: codes", () => {
  it("works once", async () => {
    const person = await account("once");
    const code = hash();
    await waited(person.address);
    expect(await ask(person.address, code)).toBe("send");
    const good = { email: person.email, address: person.address, code };
    expect((await signIn(good)).state).toBe("in");
    expect((await signIn(good)).state).toBe("over");
  });

  it("works once when it is used on many phones at the same moment", async () => {
    const [address, code] = [hash(), hash()];
    await ask(address, code);
    const answers = await Promise.all(
      Array.from({ length: 8 }, () =>
        signIn({ email: "race@example.com", address, code, name: "Race" }),
      ),
    );
    expect(answers.filter((a) => a.state === "in")).toHaveLength(1);
    expect(answers.filter((a) => a.state === "over")).toHaveLength(7);
  });

  it("lasts 10 minutes", async () => {
    const [address, code] = [hash(), hash()];
    await ask(address, code);
    const [row] = await owner(
      "select extract(epoch from expires_at - sent_at)::int as s from $S.tools_codes where address_hash = $1",
      [address],
    );
    expect(row?.s).toBe(600);
    await owner("update $S.tools_codes set expires_at = now() where address_hash = $1", [address]);
    expect((await signIn({ email: "late@example.com", address, code, name: "Late" })).state).toBe(
      "over",
    );
  });

  it("stops after 5 wrong tries, also when they come at the same moment", async () => {
    const [address, code] = [hash(), hash()];
    await ask(address, code);
    const wrong = () => signIn({ email: "guess@example.com", address, code: hash(), name: "G" });
    expect((await wrong()).state).toBe("wrong");
    const answers = await Promise.all(Array.from({ length: 12 }, wrong));
    expect(answers.filter((a) => a.state === "wrong")).toHaveLength(3);
    expect(answers.filter((a) => a.state === "over")).toHaveLength(9);
    // The right code comes too late.
    expect((await signIn({ email: "guess@example.com", address, code, name: "G" })).state).toBe(
      "over",
    );
    const rows = await owner("select 1 from $S.tools_people where email = 'guess@example.com'");
    expect(rows).toHaveLength(0);
  });

  it("belongs to one address", async () => {
    const [a, b, code] = [hash(), hash(), hash()];
    await ask(a, code);
    await ask(b, hash());
    expect((await signIn({ email: "b@example.com", address: b, code, name: "B" })).state).toBe(
      "wrong",
    );
  });

  it("sends one code a minute to an address, also after many taps at the same moment", async () => {
    const address = hash();
    const answers = await Promise.all(Array.from({ length: 6 }, () => ask(address, hash())));
    expect(answers.filter((a) => a === "send")).toHaveLength(1);
    expect(answers.filter((a) => a === "wait")).toHaveLength(5);
    await waited(address);
    expect(await ask(address, hash())).toBe("send");
  });

  it("sends an address 5 codes an hour, whoever asks", async () => {
    const address = hash();
    for (let i = 0; i < 5; i += 1) {
      expect(await ask(address, hash())).toBe("send");
      await waited(address);
    }
    expect(await ask(address, hash())).toBe("often");
  });

  it("sends 20 codes an hour for one visitor, also at the same moment", async () => {
    const answers = await Promise.all(
      Array.from({ length: 26 }, () => ask(hash(), hash(), VISITOR)),
    );
    expect(answers.filter((a) => a === "send")).toHaveLength(20);
    expect(answers.filter((a) => a === "often")).toHaveLength(6);
    expect(await ask(hash(), hash())).toBe("send");
  });

  it("does not let a visitor over the limit use up the codes of somebody else", async () => {
    const visitor = hash();
    await Promise.all(Array.from({ length: 20 }, () => ask(hash(), hash(), visitor)));
    const address = hash();
    for (let i = 0; i < 6; i += 1) expect(await ask(address, hash(), visitor)).toBe("often");
    expect(await ask(address, hash())).toBe("send");
  });

  it("does not count codes whose email could not be sent, except for the visitor", async () => {
    const [address, visitor] = [hash(), hash()];
    for (let i = 0; i < 20; i += 1) {
      const code = hash();
      expect(await ask(address, code, visitor), `try ${i + 1}`).toBe("send");
      await server("select $S.tools_forget_code($1, $2)", [address, code]);
    }
    expect(await ask(address, hash(), visitor)).toBe("often");
    const rows = await owner("select hits from $S.rate_limits where key = 'tools:codes'");
    expect(rows).toEqual([{ hits: 0 }]);
    expect(await ask(address, hash())).toBe("send");
  });

  it("lets a person ask again at once when the email could not be sent", async () => {
    const [address, code] = [hash(), hash()];
    await ask(address, code);
    await server("select $S.tools_forget_code($1, $2)", [address, hash()]);
    expect(await ask(address, code)).toBe("wait");
    await server("select $S.tools_forget_code($1, $2)", [address, code]);
    expect(await ask(address, code)).toBe("send");
  });
});

describe("ACC-04: whether an address has an account", () => {
  it("is not said when a code is asked for", async () => {
    const known = await account("known");
    await waited(known.address);
    await owner("delete from $S.tools_codes");
    expect(await ask(known.address, hash())).toBe(await ask(hash(), hash()));
    const wrong = { code: hash() };
    expect(await signIn({ email: known.email, address: known.address, ...wrong })).toEqual({
      state: "wrong",
    });
  });

  it("is said only to somebody who has the code", async () => {
    const [address, code] = [hash(), hash()];
    await ask(address, code);
    const first = { email: "new@example.com", address, code };
    expect(await signIn(first)).toEqual({ state: "name" });
    // The same code is good for the second step.
    expect((await signIn({ ...first, name: " Comfort " })).person).toMatchObject({
      name: "Comfort",
      email: "new@example.com",
    });
  });
});

describe("ACC-05: seeing, changing and deleting the account", () => {
  it("stays signed in for 90 days, renewed by use, and until the evening on a shared computer", async () => {
    const own = await account("own");
    const shared = await account("shared", { shared: true });
    const left = async (phone: string) =>
      (
        await owner(
          "select round(extract(epoch from expires_at - now()) / 3600)::int as h from $S.tools_phones where token_hash = $1",
          [phone],
        )
      )[0]?.h;
    expect(await left(own.phone)).toBe(90 * 24);
    expect(await left(shared.phone)).toBe(12);
    const told = await me(shared.phone);
    expect(told?.shared).toBe(true);
    expect(Date.parse(told?.until as string)).toBeGreaterThan(Date.now() + 11 * 3_600_000);
    await owner(
      "update $S.tools_phones set last_seen_at = now() - interval '30 days', expires_at = expires_at - interval '30 days' where token_hash = $1",
      [own.phone],
    );
    expect(await me(own.phone)).not.toBeNull();
    expect(await left(own.phone)).toBe(90 * 24);
    await owner(
      "update $S.tools_phones set last_seen_at = now() - interval '2 days', expires_at = now() + interval '1 hour' where token_hash = $1",
      [shared.phone],
    );
    expect(await me(shared.phone)).not.toBeNull();
    expect(await left(shared.phone)).toBe(1);
    await owner("update $S.tools_phones set expires_at = now()");
    expect(await me(own.phone)).toBeNull();
  });

  it("ends the same evening on a computer that turns out to be shared", async () => {
    const [person, other] = [await account("turned"), await account("notturned")];
    await server("select $S.tools_share($1)", [person.phone]);
    const told = await me(person.phone);
    expect(told?.shared).toBe(true);
    expect(Date.parse(told?.until as string)).toBeLessThan(Date.now() + 12.1 * 3_600_000);
    expect((await me(other.phone))?.shared).toBe(false);
  });

  it("changes the name and the answer, with the date of the answer", async () => {
    const person = await account("change");
    await owner("update $S.tools_people set news_at = now() - interval '1 day' where id = $1", [
      person.id,
    ]);
    const before = await me(person.phone);
    const change = async (name: string, news: boolean) =>
      (await server("select $S.tools_change($1, $2, $3) as r", [person.phone, name, news]))[0]
        ?.r as Row;
    const renamed = await change("Musu K.", false);
    expect(renamed).toMatchObject({ name: "Musu K.", news: false, newsAt: before?.newsAt });
    const yes = await change("Musu K.", true);
    expect(yes.news).toBe(true);
    expect(yes.newsAt).not.toBe(before?.newsAt);
  });

  it("changes the address only with a code sent to the new one", async () => {
    const person = await account("oldaddress");
    const other = await account("taken");
    const change = async (email: string, address: string, code: string, phone = person.phone) =>
      (
        await server("select $S.tools_change_email($1, $2, $3, $4) as r", [
          phone,
          email,
          address,
          code,
        ])
      )[0]?.r as Answer;
    const [address, code] = [hash(), hash()];
    await ask(address, code);
    expect(await change("new2@example.com", address, hash())).toEqual({ state: "wrong" });
    expect(await change("new2@example.com", address, code, hash())).toEqual({ state: "out" });
    expect(await change(other.email, address, code)).toEqual({ state: "taken" });
    expect((await change("new2@example.com", address, code)).person?.email).toBe(
      "new2@example.com",
    );
    expect((await change("new3@example.com", address, code)).state).toBe("over");
  });

  it("deletes everything at once and signs out every phone", async () => {
    const person = await account("gone");
    const second = hash();
    const code = hash();
    await ask(person.address, code);
    await signIn({ email: person.email, address: person.address, code, phone: second });
    const bystander = await account("stays");
    const remove = async (phone: string) =>
      (await server("select $S.tools_delete($1) as r", [phone]))[0]?.r;
    expect(await remove(hash())).toBe(false);
    expect(await remove(person.phone)).toBe(true);
    expect(await me(person.phone)).toBeNull();
    expect(await me(second)).toBeNull();
    const [left] = await owner(
      `select (select count(*)::int from $S.tools_people where email = $1) as people,
        (select count(*)::int from $S.tools_phones where person_id = $2) as phones`,
      [person.email, person.id],
    );
    expect(left).toEqual({ people: 0, phones: 0 });
    expect(await me(bystander.phone)).not.toBeNull();
  });

  it("deletes also while other phones of the account are opening the page", async () => {
    for (let round = 0; round < 8; round += 1) {
      const person = await account(`busy${round}`);
      const others = Array.from({ length: 5 }, hash);
      await owner(
        `insert into $S.tools_phones (token_hash, person_id, last_seen_at, expires_at)
         select t, $1, now() - interval '3 days', now() + interval '9 days' from unnest($2::text[]) t`,
        [person.id, others],
      );
      const work = others.map((phone) => me(phone));
      const gone = server("select $S.tools_delete($1) as r", [person.phone]);
      await Promise.all(work);
      expect((await gone)[0]?.r).toBe(true);
    }
  });

  it("signs out one phone", async () => {
    const person = await account("signout");
    await server("select $S.tools_sign_out($1)", [person.phone]);
    expect(await me(person.phone)).toBeNull();
    expect(await owner("select 1 from $S.tools_people where id = $1", [person.id])).toHaveLength(1);
  });
});

describe("ACC-06: codes of one day", () => {
  it("stops at 60, also when many people ask at the same moment", async () => {
    const answers = await Promise.all(Array.from({ length: 70 }, () => ask(hash(), hash())));
    expect(answers.filter((a) => a === "send")).toHaveLength(60);
    expect(answers.filter((a) => a === "full")).toHaveLength(10);
  });
});

describe("ACC-08: the stop link", () => {
  it("ends the news of one person and does nothing else", async () => {
    const person = await account("stop", { news: true });
    const other = await account("stillnews", { news: true });
    const stop = async (code: string) =>
      (await server("select $S.tools_stop_news($1) as r", [code]))[0]?.r;
    expect(await stop(randomUUID())).toBe(false);
    expect(await stop(person.stop)).toBe(true);
    const after = await me(person.phone);
    expect(after).toMatchObject({ news: false, email: person.email });
    // A second tap says the same and leaves the date alone.
    expect(await stop(person.stop)).toBe(true);
    expect((await me(person.phone))?.newsAt).toBe(after?.newsAt);
    expect((await me(other.phone))?.news).toBe(true);
  });
});

describe("ACC-09: the activity log", () => {
  it("records that an admin deleted an account, without a name or an address", async () => {
    const person = await account("logged", { news: true, name: "Unmistakable Name" });
    await server("select $S.tools_change($1, 'Unmistakable Name', false)", [person.phone]);
    await asAdmin(sql, admin, (tx) =>
      tx.unsafe(`select ${schema}.tools_remove_person('${person.id}')`),
    );
    expect(await me(person.phone)).toBeNull();
    const events = await owner(
      "select actor_id, action, area, summary, record_id, before, after, e::text as whole from $S.audit_events e where table_name like 'tools%'",
    );
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      actor_id: admin.adminId,
      action: "delete",
      area: "system",
      summary: "Deleted a Corex Tools account",
      record_id: person.id,
      before: null,
      after: null,
    });
    const [named] = await owner(
      "select count(*)::int as n from $S.audit_events e where e::text ilike any (array['%logged@example.com%', '%Unmistakable%'])",
    );
    expect(named?.n).toBe(0);
  });
});

describe("accounts nobody uses", () => {
  it("go 30 days after one email, unless the person comes back", async () => {
    const [idle, back, active] = [
      await account("idle"),
      await account("back"),
      await account("active"),
    ];
    await owner(
      "update $S.tools_people set last_seen_at = now() - interval '2 years 1 day' where id = any($1)",
      [[idle.id, back.id]],
    );
    const unused = async () =>
      (await server("select id from $S.tools_unused(10)")).map((r) => r.id).sort();
    expect(await unused()).toEqual([idle.id, back.id].sort());
    await server("select $S.tools_warned($1)", [idle.id]);
    await server("select $S.tools_warned($1)", [back.id]);
    // An account that is in use cannot be marked by mistake.
    await server("select $S.tools_warned($1)", [active.id]);
    expect(await unused()).toEqual([]);
    // The two of today count against the day's ten, also when the job runs again.
    await owner(
      "update $S.tools_people set last_seen_at = now() - interval '3 years' where id = $1",
      [active.id],
    );
    expect(await server("select id from $S.tools_unused(2)")).toEqual([]);
    expect(await server("select id from $S.tools_unused(3)")).toEqual([{ id: active.id }]);
    await owner("update $S.tools_people set last_seen_at = now() where id = $1", [active.id]);
    await owner(
      "insert into $S.rate_limits (key, window_start, hits) values ('tools:visitor:old', now() - interval '3 hours', 1), ('other:old', now() - interval '3 hours', 1)",
    );
    // The count of the day's emails is as old as the day, and the clean-up runs in its middle.
    await owner(
      "insert into $S.rate_limits (key, window_start, hits) values ('tools:codes', now() - interval '7 hours', 60)",
    );
    await owner("update $S.tools_phones set last_seen_at = now() - interval '2 days'");
    await me(back.phone);
    await owner(
      "update $S.tools_people set warned_at = warned_at - interval '31 days' where warned_at is not null",
    );
    expect((await server("select $S.tools_clean_up() as n"))[0]?.n).toBe(1);
    expect(
      await owner(
        "select distinct key from $S.rate_limits where key in ('tools:visitor:old', 'other:old', 'tools:codes') order by key",
      ),
    ).toEqual([{ key: "other:old" }, { key: "tools:codes" }]);
    const left = await owner("select id from $S.tools_people where id = any($1)", [
      [idle.id, back.id, active.id],
    ]);
    expect(left.map((r) => r.id).sort()).toEqual([back.id, active.id].sort());
  });
});
