// Monthly billing and maintenance (docs/monthly-billing-plan.md, BIL-01 to BIL-12) and the end
// of a subscription (docs/no-grace-plan.md, END-01 to END-12): when an invoice is made and
// due, the end of the month, who may still work, paying ahead or late, pausing, stopping,
// maintenance, and yearly clients left as they were. The schema's own "today" is
// replaced by a clock the tests set, so a year can pass day by day.
import { randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migrateSchema } from "../src/migrations.ts";
import { asAdmin as runAs, asServiceRole, type TestAdmin, verifiedAdmin } from "./admin-helpers.ts";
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
const schema = uniqueSchema("monthly");
const users: string[] = [];
let admin: TestAdmin;
let outsider: string;

const asAdmin = <T>(fn: (tx: TransactionSql) => Promise<T>) => runAs(sql, admin, fn);

type Client = { clientId: string; contractId: string; subId: string };
type Overview = {
  state: string;
  next: string | null;
  paid_until: string | null;
  days_late: number;
  open_until: string | null;
  view_until: string | null;
  stops_on: string | null;
  invoice_status: string | null;
  amount_minor: string;
};
type Invoice = {
  id: string;
  status: string;
  renewal_for: string;
  renewal_until: string;
  renewal_months: number;
  due_date: string | null;
  total_minor: string;
};

const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** The same rule as month_start(), written on its own. */
function monthStart(from: string, anchor: number, n: number): string {
  const [y = 0, m = 1] = from.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(anchor, last))).toISOString().slice(0, 10);
}

async function setToday(day: string) {
  await sql.unsafe(`update ${schema}.test_clock set today = $1`, [day]);
}

async function job(email = true) {
  const [row] = await asServiceRole(sql, (tx) =>
    tx.unsafe<
      {
        r: {
          renewals: { invoice_id: string }[];
          reminders: { invoice_id: string; stage: string }[];
          summary: { not_made: { client: string; reason: string }[] };
        };
      }[]
    >(`select ${schema}.daily_job($1, 'manual') as r`, [email]),
  );
  if (!row) throw new Error("job did not run");
  return row.r;
}

async function newClient(
  name: string,
  over: Record<string, unknown> = {},
  goLive?: string,
): Promise<Client> {
  const [row] = await asAdmin((tx) =>
    tx.unsafe<{ id: string }[]>(`select ${schema}.create_client(null, $1::jsonb) as id`, [
      {
        name,
        contact_name: "Esther Dolo",
        contact_phone: "+231 88 555 0601",
        product: "loyalty",
        plan: "managed",
        billing_period: "month",
        total_minor: 15000,
        currency: "USD",
        signed_on: "2026-12-01",
        renewal_minor: 4500,
        ...over,
      } as never,
    ]),
  );
  const clientId = row?.id ?? "";
  if (goLive) await environment(clientId, "live", goLive);
  const [ids] = await sql.unsafe<{ contract: string; sub: string | null }[]>(
    `select k.id as contract, s.id as sub from ${schema}.contracts k
     left join ${schema}.subscriptions s on s.contract_id = k.id where k.client_id = $1`,
    [clientId],
  );
  return { clientId, contractId: ids?.contract ?? "", subId: ids?.sub ?? "" };
}

async function environment(clientId: string, state: string, wentLiveOn?: string) {
  await asAdmin((tx) =>
    tx.unsafe(
      `update ${schema}.deployments set environment = $2, went_live_on = coalesce($3::date, went_live_on)
       where client_id = $1`,
      [clientId, state, wentLiveOn ?? null],
    ),
  );
}

async function invoices(c: Client): Promise<Invoice[]> {
  return sql.unsafe<Invoice[]>(
    `select id, status, renewal_for::text, renewal_until::text, renewal_months, due_date::text, total_minor::text
     from ${schema}.invoices where contract_id = $1 and status <> 'void' order by renewal_for`,
    [c.contractId],
  );
}

async function overview(c: Client): Promise<Overview> {
  const rows = await asAdmin((tx) =>
    tx.unsafe<Overview[]>(
      `select state, next_renewal_on::text as next, paid_until::text, days_late, open_until::text,
              view_until::text, stops_on::text, invoice_status, amount_minor::text
       from ${schema}.subscription_overview() where client_id = $1`,
      [c.clientId],
    ),
  );
  if (!rows[0]) throw new Error("no overview");
  return rows[0];
}

async function attention(c: Client) {
  const rows = await asAdmin((tx) =>
    tx.unsafe<{ kind: string; title: string; detail: string; href: string }[]>(
      `select kind, title, detail, href from ${schema}.attention_items()`,
    ),
  );
  const [client] = await sql.unsafe<{ name: string }[]>(
    `select name from ${schema}.clients where id = $1`,
    [c.clientId],
  );
  return rows.filter((r) => r.title.includes(client?.name ?? "?"));
}

const call = (text: string, values: unknown[]) =>
  asAdmin((tx) => tx.unsafe<{ r: string }[]>(`select ${schema}.${text} as r`, values as never[]));

async function pay(invoiceId: string, amount: number, currency = "USD"): Promise<string> {
  const id = randomUUID();
  await call(`record_payment($1, $2, $3, $4, 'orange_money')`, [id, invoiceId, amount, currency]);
  return id;
}

const create = async (c: Client, months: number | null = null) =>
  (await call(`create_renewal_draft($1, $2)`, [c.subId, months]))[0]?.r ?? "";
const save = (c: Client, p: Record<string, unknown>) =>
  call(`save_subscription($1, $2::jsonb)`, [
    c.subId,
    { period: "month", amount_minor: 4500, months_per_invoice: 1, extras: [], ...p },
  ]);

beforeAll(async () => {
  await migrateSchema(sql, schema, "admin");
  await sql.unsafe(`create table ${schema}.test_clock (today date not null)`);
  await sql.unsafe(`insert into ${schema}.test_clock values ('2027-01-10')`);
  await sql.unsafe(`create or replace function ${schema}.today_monrovia() returns date
    language sql stable security definer set search_path = '' as $$ select today from ${schema}.test_clock $$`);
  admin = await verifiedAdmin(sql, keys, schema, "fatu", users);
  outsider = await createTestUser(keys, testEmail("outsider"), "Outsider-Test-2026!");
  users.push(outsider);
});

/** Every test starts without clients that still get invoices. */
beforeEach(async () => {
  await sql.unsafe(
    `update ${schema}.subscriptions set ended_at = coalesce(ended_at, now()), paused_at = null`,
  );
});

afterAll(async () => {
  await dropSchemas(sql, schema);
  await sql.unsafe(`delete from storage.buckets where id = $1`, [schema]).catch(() => undefined);
  await deleteTestUsers(keys, ...users);
  await sql.end();
});

describe("a client who pays by the month", () => {
  it("BIL-01, BIL-02: setup first, and the first month is due a week after going live", async () => {
    await setToday("2027-03-12");
    const c = await newClient("Mama Tee Kitchen");
    const [contract] = await sql.unsafe<{ milestone_scheme: number[]; total_minor: string }[]>(
      `select milestone_scheme, total_minor from ${schema}.contracts where id = $1`,
      [c.contractId],
    );
    expect(contract?.milestone_scheme).toEqual([100]);
    expect((await overview(c)).state).toBe("starts_at_go_live");
    expect((await job()).renewals).toHaveLength(0);
    await expect(create(c)).rejects.toThrow(/starts when the client goes live/);

    const live = await newClient("Mama Tee Bakery", {}, "2027-03-12");
    await job();
    expect(await invoices(live)).toMatchObject([
      {
        status: "issued",
        renewal_for: "2027-03-12",
        renewal_until: "2027-04-11",
        renewal_months: 1,
        due_date: "2027-03-19",
        total_minor: "4500",
      },
    ]);
    expect(await overview(live)).toMatchObject({
      state: "due_soon",
      next: "2027-04-12",
      paid_until: null,
    });
  });

  it("BIL-03: the next invoice comes 7 days before the last paid day, once, and is due that day", async () => {
    await setToday("2027-03-12");
    const c = await newClient("Seaview Lounge", {}, "2027-03-12");
    await job();
    await pay((await invoices(c))[0]?.id ?? "", 4500);
    expect(await overview(c)).toMatchObject({ state: "active", paid_until: "2027-04-11" });
    await setToday("2027-04-03");
    expect((await job()).renewals).toHaveLength(0);
    await setToday("2027-04-04");
    expect((await job()).renewals).toHaveLength(1);
    expect((await job()).renewals).toHaveLength(0);
    expect((await invoices(c))[1]).toMatchObject({
      renewal_for: "2027-04-12",
      due_date: "2027-04-11",
      status: "issued",
    });
    const [line] = await sql.unsafe<{ description: string; details: string }[]>(
      `select description, details from ${schema}.invoice_lines where invoice_id = $1`,
      [(await invoices(c))[1]?.id ?? ""],
    );
    expect(line).toEqual({
      description: "Monthly payment",
      details: "Customer Loyalty, 12 Apr 2027 to 11 May 2027",
    });
  });

  it("with client email off the invoice waits as a draft, and sending it late never moves the month", async () => {
    await setToday("2027-03-12");
    const c = await newClient("Red Light Grill", {}, "2027-03-12");
    await job(false);
    const [draft] = await invoices(c);
    expect(draft).toMatchObject({ status: "draft", due_date: null });
    expect(await attention(c)).toMatchObject([
      {
        kind: "renewal",
        title: "Red Light Grill: invoice for 12 Mar ready to send",
        detail: "Monthly payment · US$45.00 a month",
        href: `/invoices/${draft?.id}`,
      },
      { kind: "not_connected", title: "Red Light Grill is not connected" },
    ]);
    await setToday("2027-03-15");
    await call(`issue_invoice($1)`, [draft?.id]);
    expect((await invoices(c))[0]).toMatchObject({
      due_date: "2027-03-22",
      renewal_for: "2027-03-12",
      renewal_until: "2027-04-11",
    });
    await pay(draft?.id ?? "", 4500);
    // Sent early: still due on the last day already paid, whatever the draft's terms say.
    await setToday("2027-04-05");
    await job(false);
    const second = (await invoices(c))[1];
    await sql.unsafe(`update ${schema}.invoices set payment_terms_days = 30 where id = $1`, [
      second?.id ?? "",
    ]);
    await call(`issue_invoice($1)`, [second?.id]);
    // Sent a day late by hand, so the client still has its 7 days.
    expect((await invoices(c))[1]?.due_date).toBe("2027-04-12");
  });

  it("BIL-04: the 31st goes to the last day of short months and back", async () => {
    await setToday("2027-01-31");
    const c = await newClient("Month End Bar", {}, "2027-01-31");
    for (let i = 0; i < 14; i++) await create(c);
    const rows = await invoices(c);
    expect(rows.map((r) => r.renewal_for).slice(0, 5)).toEqual([
      "2027-01-31",
      "2027-02-28",
      "2027-03-31",
      "2027-04-30",
      "2027-05-31",
    ]);
    expect(rows[13]?.renewal_for).toBe("2028-02-29");
    // Every day is on exactly one invoice.
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i]?.renewal_for).toBe(addDays(rows[i - 1]?.renewal_until ?? "", 1));
    }
  });

  it("a year day by day, for every starting day, matches a calculation made apart", async () => {
    const starts = [
      "2027-01-28",
      "2027-01-29",
      "2027-01-30",
      "2027-01-31",
      "2027-02-01",
      "2027-02-15",
    ];
    await setToday("2027-01-28");
    const clients: { c: Client; start: string }[] = [];
    for (const start of starts) clients.push({ c: await newClient(`Daily ${start}`), start });
    for (let day = "2027-01-28"; day <= "2028-03-05"; day = addDays(day, 1)) {
      await setToday(day);
      for (const { c, start } of clients)
        if (start === day) await environment(c.clientId, "live", day);
      await job();
      // They pay on the day it is due.
      const due = await sql.unsafe<{ id: string }[]>(
        `select id from ${schema}.invoices where status = 'issued' and renewal_until is not null
         and contract_id = any($1) and due_date = $2`,
        [clients.map((x) => x.c.contractId), day],
      );
      for (const { id } of due) await pay(id, 4500);
    }
    for (const { c, start } of clients) {
      const expected: [string, string, string, string][] = [];
      const anchor = Number(start.slice(8));
      for (let n = 0; addDays(monthStart(start, anchor, n), -8) <= "2028-03-05"; n++) {
        const from = monthStart(start, anchor, n);
        expected.push([
          from,
          addDays(monthStart(start, anchor, n + 1), -1),
          n === 0 ? addDays(from, 7) : addDays(from, -1),
          addDays(from, -1) <= "2028-03-05" ? "paid" : "issued",
        ]);
      }
      expect(
        (await invoices(c)).map((i) => [i.renewal_for, i.renewal_until, i.due_date, i.status]),
        start,
      ).toEqual(expected);
      const [reminded] = await sql.unsafe<{ n: string }[]>(
        `select count(*) as n from ${schema}.renewal_reminders r join ${schema}.invoices i on i.id = r.invoice_id
         where i.contract_id = $1`,
        [c.contractId],
      );
      // One reminder for each invoice whose last day but one has come.
      expect(reminded?.n).toBe(
        String(expected.filter(([, , due]) => addDays(due, -1) <= "2028-03-05").length),
      );
    }
  }, 240_000);

  it("extras are on the same invoice, and one invoice can cover several months", async () => {
    await setToday("2027-05-01");
    const c = await newClient(
      "Three Branches",
      { extras: [{ name: "Extra branch", quantity: 2, unit_amount_minor: 2000 }] },
      "2027-05-01",
    );
    expect((await overview(c)).amount_minor).toBe("8500");
    await save(c, {
      months_per_invoice: 3,
      extras: [{ name: "Extra branch", quantity: 2, unit_amount_minor: 2000 }],
    });
    await job();
    const [first] = await invoices(c);
    expect(first).toMatchObject({
      renewal_months: 3,
      renewal_until: "2027-07-31",
      total_minor: String(8500 * 3),
    });
    const lines = await sql.unsafe<{ description: string; quantity: string; amount: string }[]>(
      `select description, quantity::int::text as quantity, amount_minor::text as amount
       from ${schema}.invoice_lines where invoice_id = $1 order by position`,
      [first?.id ?? ""],
    );
    expect(lines).toEqual([
      { description: "Monthly payment", quantity: "3", amount: "13500" },
      { description: "Extra branch", quantity: "6", amount: "12000" },
    ]);
    // Six months in one go, this time only.
    await create(c, 6);
    expect((await invoices(c))[1]).toMatchObject({
      renewal_months: 6,
      renewal_for: "2027-08-01",
      renewal_until: "2028-01-31",
    });
    await expect(create(c, 5)).rejects.toThrow(/1, 3, 6 or 12 months/);
    for (const extras of [
      [{ name: "", quantity: 1, unit_amount_minor: 5 }],
      [{ name: "x", quantity: 0, unit_amount_minor: 5 }],
      [{ name: "x", quantity: 1, unit_amount_minor: -5 }],
      [{ name: "x", quantity: 1.5, unit_amount_minor: 5 }],
      { name: "x" },
    ]) {
      await expect(save(c, { extras })).rejects.toThrow(/subscriptions_extras_check/);
    }
  });
});

describe("the end of a subscription", () => {
  /** What the client's own system is told, and what it does with it today. */
  async function access(c: Client) {
    const [row] = await asServiceRole(sql, (tx) =>
      tx.unsafe<{ open: string | null; view: string | null; unpaid: boolean; today: string }[]>(
        `select open_until::text as open, view_until::text as view, unpaid, today::text as today
         from ${schema}.system_access((select id from ${schema}.deployments where client_id = $1))`,
        [c.clientId],
      ),
    );
    if (!row) return "unknown";
    if (row.open === null || row.today <= row.open) return "open";
    return row.view !== null && row.today <= row.view ? "view" : "closed";
  }

  it("END-01 to END-04: one reminder, then only viewing for 30 days, then closed; never a second invoice", async () => {
    await setToday("2027-03-12");
    const c = await newClient("Slow Payer", {}, "2027-03-12");
    await job();
    const reminders: string[] = [];
    const made: string[] = [];
    const states: [string, string, string][] = [];
    for (let day = "2027-03-13"; day <= "2027-06-30"; day = addDays(day, 1)) {
      await setToday(day);
      const result = await job();
      const own = (await invoices(c)).map((i) => i.id);
      for (const r of result.reminders)
        if (own.includes(r.invoice_id)) reminders.push(`${day} ${r.stage}`);
      if (result.renewals.length) made.push(day);
      const { state } = await overview(c);
      if (states.at(-1)?.[1] !== state) states.push([day, state, await access(c)]);
    }
    expect(states).toEqual([
      ["2027-03-13", "due_soon", "open"],
      ["2027-03-20", "view_only", "view"],
      ["2027-04-19", "closed", "closed"],
    ]);
    expect(reminders).toEqual(["2027-03-18 1d"]);
    expect(made).toEqual([]);
    expect((await attention(c)).map((a) => [a.kind, a.title])).toEqual([
      ["closed", "Slow Payer is closed since 19 Apr"],
    ]);
  });

  it("END-05: paid after it closed, the month starts the day they pay, and void puts it back", async () => {
    await setToday("2027-03-12");
    const c = await newClient("Back Again", {}, "2027-03-12");
    await job();
    await setToday("2027-04-25");
    expect(await access(c)).toBe("closed");
    const id = (await invoices(c))[0]?.id ?? "";
    await pay(id, 2000);
    expect(await access(c)).toBe("closed");
    const payment = await pay(id, 2500);
    expect(await access(c)).toBe("open");
    expect(await overview(c)).toMatchObject({
      state: "active",
      paid_until: "2027-05-24",
      next: "2027-05-25",
    });
    const [saved] = await sql.unsafe<{ until: string; status: string }[]>(
      `select paid_until::text as until, status from ${schema}.invoices where id = $1`,
      [id],
    );
    expect(saved).toEqual({ until: "2027-05-24", status: "paid" });
    // The payment bounces: they can look again for 30 days, and not work.
    await call(`void_payment($1, 'Bounced')`, [payment]);
    expect(await access(c)).toBe("view");
    expect((await overview(c)).paid_until).toBeNull();
    await pay(id, 2500);
    expect(await access(c)).toBe("open");
    await setToday("2027-05-17");
    expect((await job()).renewals).toHaveLength(1);
    expect((await invoices(c))[1]).toMatchObject({
      renewal_for: "2027-05-25",
      due_date: "2027-05-24",
    });
  });

  it("paid in time, or while more days run, the dates stay as printed", async () => {
    await setToday("2027-03-12");
    const c = await newClient("On Time", {}, "2027-03-12");
    await job();
    await setToday("2027-03-19");
    await pay((await invoices(c))[0]?.id ?? "", 4500);
    expect((await overview(c)).paid_until).toBe("2027-04-11");
    await setToday("2027-04-04");
    await job();
    await setToday("2027-04-11");
    await call(`give_more_days($1, '2027-04-20', 'Bank transfer on its way')`, [c.subId]);
    await setToday("2027-04-18");
    expect(await access(c)).toBe("open");
    await pay((await invoices(c))[1]?.id ?? "", 4500);
    expect((await overview(c)).paid_until).toBe("2027-05-11");
  });

  it("END-06: a system never closes for an invoice that was not sent, and has 7 days after it was", async () => {
    await setToday("2027-03-12");
    const c = await newClient("Not Told", {}, "2027-03-12");
    await job(false);
    await setToday("2027-08-01");
    expect(await access(c)).toBe("open");
    expect((await attention(c)).map((a) => a.kind)).toContain("renewal");
    await call(`issue_invoice($1)`, [(await invoices(c))[0]?.id]);
    await setToday("2027-08-08");
    expect(await access(c)).toBe("open");
    expect((await attention(c))[0]).toMatchObject({
      kind: "ending",
      title: "Not Told closes tonight",
      detail: "Not paid: US$45.00 · check that the money has not come in",
    });
    await setToday("2027-08-09");
    expect(await access(c)).toBe("view");
  });

  it("END-07: only the owner gives more days, with a reason, 30 days at most, and it is logged", async () => {
    await setToday("2027-03-12");
    const c = await newClient("Bank Is Slow", {}, "2027-03-12");
    await job();
    await setToday("2027-03-25");
    expect(await access(c)).toBe("view");
    const other = await verifiedAdmin(sql, keys, schema, "second", users);
    await expect(
      runAs(sql, other, (tx) =>
        tx.unsafe(`select ${schema}.give_more_days($1, '2027-03-30', 'Please')`, [c.subId]),
      ),
    ).rejects.toThrow(/Only the owner/);
    await expect(
      asAdmin((tx) =>
        tx.unsafe(
          `update ${schema}.subscriptions set keep_open_until = '2030-01-01', keep_open_reason = 'mine' where id = $1`,
          [c.subId],
        ),
      ),
    ).rejects.toThrow(/Give more days/);
    const give = (until: string | null, reason: string) =>
      call(`give_more_days($1, $2, $3)`, [c.subId, until, reason]);
    await expect(give("2027-03-30", " ")).rejects.toThrow(/Say why/);
    await expect(give("2027-04-25", "Too long")).rejects.toThrow(/30 days from now/);
    await expect(give("2027-03-24", "Past")).rejects.toThrow(/from today/);
    await give("2027-03-30", "Orange Money is down");
    expect(await access(c)).toBe("open");
    expect((await overview(c)).state).toBe("due_soon");
    const [log] = await sql.unsafe<{ reason: string }[]>(
      `select reason from ${schema}.audit_events where table_name = 'subscriptions' and record_id = $1
       order by seq desc limit 1`,
      [c.subId],
    );
    expect(log?.reason).toBe("Orange Money is down");
    await give(null, "");
    expect(await access(c)).toBe("view");
  });

  it("END-08: by the year: 30 days before, then 7 and 1; paid late, the year starts that day", async () => {
    await setToday("2027-01-15");
    const c = await newClient(
      "Yearly Clinic",
      { product: "clinic", billing_period: undefined, renewal_minor: 60000 },
      "2027-01-15",
    );
    const seen: string[] = [];
    for (let day = "2027-12-10"; day <= "2028-02-20"; day = addDays(day, 1)) {
      await setToday(day);
      const result = await job();
      if (result.renewals.length) seen.push(`${day} invoice`);
      for (const r of result.reminders) seen.push(`${day} ${r.stage}`);
      const { state } = await overview(c);
      if (!seen.some((x) => x.endsWith(` ${state}`))) seen.push(`${day} ${state}`);
    }
    // The last paid day is 14 January 2028.
    expect(seen).toEqual([
      "2027-12-10 active",
      "2027-12-15 invoice",
      "2027-12-15 due_soon",
      "2028-01-07 7d",
      "2028-01-13 1d",
      "2028-01-15 view_only",
      "2028-02-14 closed",
    ]);
    const payment = await pay((await invoices(c))[0]?.id ?? "", 60000);
    expect(await overview(c)).toMatchObject({ next: "2029-02-20", paid_until: "2029-02-19" });
    expect(await access(c)).toBe("open");
    // The payment bounces: they can look again for 30 days, and not work.
    await call(`void_payment($1, 'Bounced')`, [payment]);
    expect(await access(c)).toBe("view");
    await pay((await invoices(c))[0]?.id ?? "", 60000);
    expect((await overview(c)).next).toBe("2029-02-20");
  });

  it("END-09: a client who signed under the old Terms keeps 30 days, once", async () => {
    await setToday("2027-01-15");
    const c = await newClient(
      "Old Terms",
      { billing_period: undefined, renewal_minor: 60000 },
      "2027-01-15",
    );
    // As the migration sets it for everyone who was a client before.
    await sql.unsafe(
      `update ${schema}.subscriptions set keep_open_until = next_renewal_on + 30, keep_open_reason = 'Signed when the Terms gave 30 days'
       where id = $1`,
      [c.subId],
    );
    await setToday("2027-12-20");
    await job();
    await setToday("2028-02-14");
    expect(await access(c)).toBe("open");
    await setToday("2028-02-10");
    await pay((await invoices(c))[0]?.id ?? "", 60000);
    expect((await overview(c)).next).toBe("2029-01-15");
    await setToday("2028-12-20");
    await job();
    await setToday("2029-01-15");
    expect(await access(c)).toBe("view");
  });

  it("END-10: maintenance, systems being built and unknown ids never close; paused and ended do", async () => {
    await setToday("2027-01-01");
    const bought = await newClient(
      "Bought It",
      { plan: "handover", billing_period: undefined, renewal_minor: undefined },
      "2027-01-01",
    );
    await setToday("2027-07-01");
    bought.subId =
      (await call(`add_maintenance($1, 'month', 3000)`, [bought.contractId]))[0]?.r ?? "";
    await job();
    await setToday("2027-09-01");
    expect((await overview(bought)).state).toBe("support_off");
    expect(await access(bought)).toBe("open");
    expect((await attention(bought))[0]).toMatchObject({ kind: "overdue" });
    const building = await newClient("Still Building");
    expect(await access(building)).toBe("open");
    const live = await newClient("Stopped By Hand", {}, "2027-09-01");
    expect(await access(live)).toBe("open");
    await environment(live.clientId, "paused");
    expect(await access(live)).toBe("closed");
    await environment(live.clientId, "ended");
    expect(await access(live)).toBe("closed");
    const nobody = await asServiceRole(sql, (tx) =>
      tx.unsafe(`select * from ${schema}.system_access($1)`, [randomUUID()]),
    );
    expect(nobody).toEqual([]);
  });

  it("END-11: a client who gave notice can look and export for 30 days after the last day", async () => {
    await setToday("2027-03-12");
    const c = await newClient("Farewell", {}, "2027-03-12");
    await job();
    await pay((await invoices(c))[0]?.id ?? "", 4500);
    await call(`stop_subscription($1, '2027-03-12')`, [c.subId]);
    await setToday("2027-04-11");
    expect(await access(c)).toBe("open");
    await setToday("2027-04-12");
    expect(await access(c)).toBe("view");
    expect((await overview(c)).state).toBe("stop_now");
    await setToday("2027-05-12");
    expect(await access(c)).toBe("closed");
  });

  it("END-12: Admin sees which systems are connected; only the server asks for the dates", async () => {
    await setToday("2027-03-12");
    const c = await newClient("Plugged In", {}, "2027-03-12");
    await setToday("2027-03-13");
    expect((await attention(c)).map((a) => a.kind)).toContain("not_connected");
    await access(c);
    expect((await attention(c)).map((a) => a.kind)).not.toContain("not_connected");
    await expect(
      asAdmin((tx) => tx.unsafe(`select * from ${schema}.system_access($1)`, [randomUUID()])),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("voided and deleted", () => {
  it("BIL-08: a voided payment reopens only its invoice; a voided invoice opens its month again", async () => {
    await setToday("2027-03-12");
    const c = await newClient("Second Thoughts", {}, "2027-03-12");
    await job();
    const first = (await invoices(c))[0]?.id ?? "";
    const payment = await pay(first, 4500);
    await setToday("2027-04-05");
    await job();
    expect((await overview(c)).next).toBe("2027-05-12");
    await call(`void_payment($1, 'Wrong client')`, [payment]);
    expect(await overview(c)).toMatchObject({
      next: "2027-05-12",
      state: "view_only",
      paid_until: null,
    });
    await pay(first, 2000);
    expect((await overview(c)).paid_until).toBeNull();
    // April has its own invoice, so March keeps its days although it is paid late.
    await pay(first, 2500);
    expect(await overview(c)).toMatchObject({ state: "due_soon", paid_until: "2027-04-11" });

    // March is voided while April has its own invoice: only March is made again.
    const refund = await sql.unsafe<{ id: string }[]>(
      `select id from ${schema}.payments where invoice_id = $1 and status = 'posted'`,
      [first],
    );
    for (const r of refund) await call(`void_payment($1, 'Refund')`, [r.id]);
    await call(`void_invoice($1, 'Wrong amount')`, [first]);
    expect((await overview(c)).next).toBe("2027-03-12");
    // Even when three months are asked for, it stops where April begins.
    await create(c, 3);
    expect((await invoices(c)).map((i) => [i.renewal_for, i.renewal_until])).toEqual([
      ["2027-03-12", "2027-04-11"],
      ["2027-04-12", "2027-05-11"],
    ]);
    expect((await overview(c)).next).toBe("2027-05-12");
    // A deleted draft does the same.
    const draft = (await invoices(c)).find((i) => i.status === "draft");
    await call(`delete_invoice_draft($1)`, [draft?.id]);
    expect((await overview(c)).next).toBe("2027-03-12");
  });

  it("a waiting invoice is news from the moment it was made, also when it is made ahead", async () => {
    await setToday("2027-03-12");
    const c = await newClient("Ahead Bar", {}, "2027-03-12");
    const since = async () => {
      const [row] = await asAdmin((tx) =>
        tx.unsafe<{ same: boolean }[]>(
          `select a.since = i.created_at as same from ${schema}.attention_items() a
           join ${schema}.invoices i on a.href = '/invoices/' || i.id
           where i.contract_id = $1 and i.status = 'draft'`,
          [c.contractId],
        ),
      );
      return row;
    };
    // The first one is due today: the bell must still count it as new.
    const first = await create(c);
    expect(await since()).toEqual({ same: true });
    // For a month that is still far away: opening the bell must be able to clear it.
    await call(`issue_invoice($1)`, [first]);
    await pay(first, 4500);
    await create(c, 3);
    expect(await since()).toEqual({ same: true });
  });

  it("editing a draft keeps its month", async () => {
    await setToday("2027-03-12");
    const c = await newClient("Edited Draft", {}, "2027-03-12");
    const id = await create(c);
    await call(`save_invoice_draft($1, $2::jsonb)`, [
      id,
      {
        client_id: c.clientId,
        kind: "renewal",
        contract_id: c.contractId,
        renewal_for: "2027-03-12",
        currency: "USD",
        payment_terms_days: 7,
        discount_type: "percent",
        discount_value: 50,
        lines: [{ description: "Monthly payment", quantity: 1, unit_amount_minor: 4500 }],
      },
    ]);
    expect((await invoices(c))[0]).toMatchObject({
      renewal_months: 1,
      renewal_until: "2027-04-11",
      total_minor: "2250",
    });
    expect((await overview(c)).next).toBe("2027-04-12");
  });

  it("one client that cannot be invoiced does not stop the others", async () => {
    await setToday("2027-03-12");
    const broken = await newClient("Broken Contract", {}, "2027-03-12");
    const fine = await newClient("Fine Contract", {}, "2027-03-12");
    await sql.unsafe(`update ${schema}.contracts set currency = 'LRD' where id = $1`, [
      broken.contractId,
    ]);
    const result = await job();
    expect(await invoices(fine)).toHaveLength(1);
    expect(await invoices(broken)).toHaveLength(0);
    expect(result.summary.not_made).toEqual([
      { client: "Broken Contract", reason: expect.stringMatching(/contract's currency/) as string },
    ]);
    const [log] = await sql.unsafe<{ summary: string }[]>(
      `select summary from ${schema}.audit_events where action = 'daily_job' order by seq desc limit 1`,
    );
    expect(log?.summary).toContain("no invoice could be made for Broken Contract");
    expect(await attention(broken)).toMatchObject([
      { kind: "renewal", title: "Broken Contract: no invoice yet for 12 Mar" },
      { kind: "not_connected" },
    ]);
  });
});

describe("dates, pausing and stopping", () => {
  it("a go-live day entered late starts with the month that is running", async () => {
    await setToday("2027-03-05");
    const c = await newClient("Old Friend", {}, "2026-10-31");
    expect((await overview(c)).next).toBe("2027-02-28");
    await create(c);
    await create(c);
    expect((await invoices(c)).map((i) => i.renewal_for)).toEqual(["2027-02-28", "2027-03-31"]);
  });

  it("the next date can be corrected, but not into days that are already invoiced", async () => {
    await setToday("2027-03-12");
    const c = await newClient("New Date", {}, "2027-03-12");
    await job();
    await expect(save(c, { next_on: "2027-04-01" })).rejects.toThrow(/already on an invoice/);
    await expect(save(c, { next_on: "2027-03-01" })).rejects.toThrow(/before the start/);
    await save(c, { next_on: "2027-05-01", amount_minor: 5000 });
    await create(c);
    expect((await invoices(c)).map((i) => [i.renewal_for, i.renewal_until, i.total_minor])).toEqual(
      [
        ["2027-03-12", "2027-04-11", "4500"],
        ["2027-05-01", "2027-05-31", "5000"],
      ],
    );
  });

  it("a paused system gets no invoices, and the time it was paused is not billed", async () => {
    await setToday("2027-03-12");
    const c = await newClient("On Hold", {}, "2027-03-12");
    await job();
    await setToday("2027-03-28");
    expect((await overview(c)).state).toBe("view_only");
    await environment(c.clientId, "paused");
    expect((await overview(c)).state).toBe("paused");
    expect((await attention(c)).map((a) => a.kind)).toEqual(["overdue"]);
    await setToday("2027-06-20");
    expect((await job()).renewals).toHaveLength(0);
    await sql.unsafe(
      `update ${schema}.subscriptions set paused_at = '2027-03-28T10:00:00Z' where id = $1`,
      [c.subId],
    );
    await environment(c.clientId, "live");
    await pay((await invoices(c))[0]?.id ?? "", 4500);
    await job();
    // The invoice they never paid now covers the month they come back.
    expect((await invoices(c)).map((i) => i.renewal_for)).toEqual(["2027-06-20"]);
    expect((await overview(c)).paid_until).toBe("2027-07-19");
  });

  it("a pause taken back the same day forgives nothing", async () => {
    await setToday("2027-03-12");
    const c = await newClient("Wrong Button", {}, "2027-03-12");
    await setToday("2027-03-20");
    await environment(c.clientId, "paused");
    await sql.unsafe(
      `update ${schema}.subscriptions set paused_at = '2027-03-20T10:00:00Z' where id = $1`,
      [c.subId],
    );
    await environment(c.clientId, "live");
    expect((await overview(c)).next).toBe("2027-03-12");
  });

  it("BIL-09: 30 days' notice, then to the end of the month that has started", async () => {
    await setToday("2027-03-12");
    const c = await newClient("Goodbye Cafe", {}, "2027-03-12");
    await job();
    await pay((await invoices(c))[0]?.id ?? "", 4500);
    await setToday("2027-03-20");
    await expect(call(`stop_subscription($1, '2027-03-21')`, [c.subId])).rejects.toThrow(
      /today or earlier/,
    );
    const [stop] = await call(`stop_subscription($1, '2027-03-20')::text`, [c.subId]);
    expect(stop?.r).toBe("2027-05-12");
    expect(await overview(c)).toMatchObject({ state: "stopping", stops_on: "2027-05-12" });
    await setToday("2027-04-05");
    await job();
    await pay((await invoices(c))[1]?.id ?? "", 4500);
    await sql.unsafe(
      `insert into ${schema}.system_switch (deployment_id) select id from ${schema}.deployments where client_id = $1`,
      [c.clientId],
    );
    await setToday("2027-05-06");
    expect((await job()).renewals).toHaveLength(0);
    expect(await attention(c)).toMatchObject([
      { kind: "stopping", title: "Goodbye Cafe stops on 12 May" },
    ]);
    await expect(create(c)).rejects.toThrow(/is stopping/);
    await setToday("2027-05-12");
    expect((await overview(c)).state).toBe("stop_now");
    expect((await job()).renewals).toHaveLength(0);
    expect((await attention(c))[0]?.title).toBe("Goodbye Cafe has stopped");
    await environment(c.clientId, "ended");
    expect((await overview(c)).state).toBe("ended");
    expect(await attention(c)).toEqual([]);
  });

  it("exactly 30 days is enough, a paid period is never cut short, and they can stay after all", async () => {
    await setToday("2027-03-13");
    const c = await newClient("Changed My Mind", {}, "2027-03-13");
    expect((await call(`stop_subscription($1, '2027-03-13')::text`, [c.subId]))[0]?.r).toBe(
      "2027-04-13",
    );
    await call(`keep_subscription($1)`, [c.subId]);
    expect((await overview(c)).stops_on).toBeNull();
    await expect(call(`keep_subscription($1)`, [c.subId])).rejects.toThrow(/not stopping/);
    await create(c, 6);
    expect((await call(`stop_subscription($1, '2027-03-13')::text`, [c.subId]))[0]?.r).toBe(
      "2027-09-13",
    );
  });

  it("an invoice for several months never goes past the day they stop", async () => {
    await setToday("2027-03-12");
    const c = await newClient("Short Stay", {}, "2027-03-12");
    await save(c, { months_per_invoice: 12 });
    await call(`stop_subscription($1, '2027-03-12')`, [c.subId]);
    await create(c);
    expect((await invoices(c))[0]).toMatchObject({
      renewal_months: 1,
      renewal_until: "2027-04-11",
    });
  });
});

describe("maintenance and yearly clients", () => {
  const handover = { plan: "handover", billing_period: undefined, renewal_minor: undefined };

  it("BIL-10: maintenance starts the day after the free warranty, by the month or the year", async () => {
    await setToday("2027-01-01");
    const m = await newClient("Bought Monthly", handover);
    const y = await newClient("Bought Yearly", handover);
    const [mid] = await call(`add_maintenance($1, 'month', 3000)`, [m.contractId]);
    const [yid] = await call(`add_maintenance($1, 'year', 30000)`, [y.contractId]);
    m.subId = mid?.r ?? "";
    y.subId = yid?.r ?? "";
    await environment(m.clientId, "live", "2027-01-01");
    await environment(y.clientId, "live", "2027-01-01");
    expect((await overview(m)).next).toBe("2027-03-03");
    expect((await overview(y)).next).toBe("2027-03-03");
    expect((await job()).renewals).toHaveLength(0);
    await setToday("2027-01-30");
    expect((await job()).renewals).toHaveLength(0);
    await setToday("2027-01-31");
    await job();
    expect(await invoices(y)).toMatchObject([
      {
        renewal_for: "2027-03-03",
        due_date: "2027-03-02",
        renewal_until: null,
        total_minor: "30000",
      },
    ]);
    expect((await attention(y)).map((a) => a.detail)).toContain(
      "Handover plan · maintenance is arranged",
    );
    await pay((await invoices(y))[0]?.id ?? "", 30000);
    expect((await overview(y)).next).toBe("2028-03-03");
    await setToday("2027-02-23");
    await job();
    expect(await invoices(m)).toMatchObject([{ renewal_for: "2027-03-03", total_minor: "3000" }]);
    const [line] = await sql.unsafe<{ description: string }[]>(
      `select description from ${schema}.invoice_lines where invoice_id = $1`,
      [(await invoices(m))[0]?.id ?? ""],
    );
    expect(line?.description).toBe("Monthly maintenance");
  });

  it("is only for Handover clients, once, never inside the warranty, and can start again", async () => {
    await setToday("2027-01-01");
    const managed = await newClient("Hosted", {}, "2027-01-01");
    await expect(call(`add_maintenance($1, 'month', 3000)`, [managed.contractId])).rejects.toThrow(
      /Handover clients/,
    );
    const c = await newClient("Later Yes", handover, "2027-01-01");
    await expect(
      call(`add_maintenance($1, 'month', 3000, '2027-02-01')`, [c.contractId]),
    ).rejects.toThrow(/free until 2 Mar 2027/);
    await setToday("2027-07-10");
    c.subId = (await call(`add_maintenance($1, 'month', 3000)`, [c.contractId]))[0]?.r ?? "";
    expect((await overview(c)).next).toBe("2027-07-10");
    await expect(call(`add_maintenance($1, 'month', 3000)`, [c.contractId])).rejects.toThrow(
      /already has/,
    );
    await call(`stop_subscription($1, '2027-07-10')`, [c.subId]);
    await setToday("2027-08-10");
    expect((await overview(c)).state).toBe("ended");
    expect((await attention(c)).filter((a) => a.kind === "stopping")).toEqual([]);
    await setToday("2027-10-01");
    await call(`add_maintenance($1, 'year', 30000)`, [c.contractId]);
    expect(await overview(c)).toMatchObject({ next: "2027-10-01", stops_on: null });
  });

  it("BIL-11: yearly clients keep their dates, and move only when the renewal is paid", async () => {
    await setToday("2027-01-15");
    const c = await newClient(
      "Yearly School",
      {
        product: "school_highschool",
        billing_period: undefined,
        milestone_scheme: [70, 30],
        renewal_minor: 60000,
      },
      "2027-01-15",
    );
    expect(await overview(c)).toMatchObject({ state: "active", next: "2028-01-15" });
    await setToday("2027-12-14");
    expect((await job()).renewals).toHaveLength(0);
    await setToday("2027-12-15");
    await job();
    const [inv] = await invoices(c);
    expect(inv).toMatchObject({
      due_date: "2028-01-14",
      renewal_until: null,
      renewal_months: null,
    });
    expect((await overview(c)).next).toBe("2028-01-15");
    await setToday("2028-01-05");
    expect((await job()).reminders).toEqual([]);
    await setToday("2028-01-08");
    expect((await job()).reminders.map((r) => r.stage)).toEqual(["7d"]);
    const payment = await pay(inv?.id ?? "", 60000);
    expect((await overview(c)).next).toBe("2029-01-15");
    await call(`void_payment($1, 'Mistake')`, [payment]);
    expect((await overview(c)).next).toBe("2028-01-15");
    // A yearly client who stops is not invoiced for the next year.
    await pay(inv?.id ?? "", 60000);
    expect((await call(`stop_subscription($1, '2028-01-08')::text`, [c.subId]))[0]?.r).toBe(
      "2029-01-15",
    );
    await setToday("2028-12-20");
    expect((await job()).renewals).toHaveLength(0);
    expect((await overview(c)).state).toBe("stopping");
  });

  it("BIL-12: changing between year and month waits for open invoices and never moves a date twice", async () => {
    await setToday("2027-01-15");
    const c = await newClient(
      "Switcher",
      { billing_period: undefined, milestone_scheme: [100], renewal_minor: 45000 },
      "2027-01-15",
    );
    await setToday("2028-01-01");
    await job();
    await expect(save(c, {})).rejects.toThrow(/has an open invoice/);
    const yearly = (await invoices(c))[0]?.id ?? "";
    const payment = await pay(yearly, 45000);
    await save(c, {});
    expect((await overview(c)).next).toBe("2029-01-15");
    // The old yearly payment is voided later: the monthly date stays.
    await call(`void_payment($1, 'Bounced')`, [payment]);
    expect((await overview(c)).next).toBe("2029-01-15");
    await pay(yearly, 45000);
    await setToday("2029-01-10");
    await job();
    const month = (await invoices(c))[1];
    expect(month).toMatchObject({ renewal_for: "2029-01-15", renewal_months: 1 });
    await pay(month?.id ?? "", 4500);
    await save(c, { period: "year", amount_minor: 45000 });
    expect((await overview(c)).next).toBe("2029-02-15");
    await setToday("2029-01-16");
    await job();
    expect((await invoices(c))[2]).toMatchObject({
      renewal_for: "2029-02-15",
      renewal_until: null,
      total_minor: "45000",
    });
  });

  it("from month to year before the first invoice keeps the first year", async () => {
    await setToday("2027-01-15");
    const c = await newClient("Early Switch", {}, "2027-01-15");
    await save(c, { period: "year", amount_minor: 45000 });
    expect((await overview(c)).next).toBe("2028-01-15");
  });
});

describe("who may do what", () => {
  it("only a signed-in admin sees or changes anything", async () => {
    await setToday("2027-03-12");
    const c = await newClient("Private Bar", {}, "2027-03-12");
    const as = (text: string, values: unknown[]) =>
      asUser(sql, outsider, (tx) =>
        tx.unsafe(`select * from ${schema}.${text}`, values as never[]),
      );
    expect(await as(`subscription_overview()`, [])).toEqual([]);
    await expect(as(`create_renewal_draft($1)`, [c.subId])).rejects.toThrow();
    await expect(as(`stop_subscription($1, '2027-03-12')`, [c.subId])).rejects.toThrow(/not found/);
    await expect(as(`add_maintenance($1, 'month', 1)`, [c.contractId])).rejects.toThrow(
      /not found/,
    );
    await expect(
      as(`save_subscription($1, '{"period":"month","amount_minor":1}'::jsonb)`, [c.subId]),
    ).rejects.toThrow(/not found/);
    // The parts inside are not for calling from outside, admins included.
    for (const inner of [
      `renewal_draft('${c.subId}')`,
      `refresh_next_month('${c.contractId}')`,
      `unpaid_months('${c.contractId}')`,
    ]) {
      await expect(
        asAdmin((tx) => tx.unsafe(`select ${schema}.${inner}`)),
        inner,
      ).rejects.toThrow(/permission denied/);
    }
  });
});
