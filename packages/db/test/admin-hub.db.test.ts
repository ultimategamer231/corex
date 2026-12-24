// Business Hub (docs/business-hub-plan.md): who can see a file, publishing rules, orders,
// personal links and how long a buyer's details are kept.
import { randomBytes, randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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
const schema = uniqueSchema("hub");
const users: string[] = [];
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const TABLES = [
  "hub_tools",
  "hub_retired_addresses",
  "hub_files",
  "hub_pictures",
  "hub_orders",
  "hub_links",
  "hub_previews",
  "hub_downloads",
];
let admin: TestAdmin;
let outsider = "";

const hash = () => randomBytes(32).toString("hex");
const asAdmin = <T>(fn: (tx: TransactionSql) => Promise<T>) => runAs(sql, admin, fn);
type Row = Record<string, unknown>;
const admins = (query: string, params: unknown[] = []) =>
  asAdmin((tx) => tx.unsafe<Row[]>(query.replaceAll("$S", schema), params as never[]));
const server = (query: string, params: unknown[] = []) =>
  asServiceRole(sql, (tx) => tx.unsafe<Row[]>(query.replaceAll("$S", schema), params as never[]));
const owner = (query: string, params: unknown[] = []) =>
  sql.unsafe<Row[]>(query.replaceAll("$S", schema), params as never[]);

async function addTool(slug: string, priceCents = 0): Promise<string> {
  const id = randomUUID();
  await admins(
    `insert into $S.hub_tools (id, slug, title, line, description, inside, price_cents)
     values ($1, $2, $3, 'One line about it.', 'What it does.', '{One,Two}', $4)`,
    [id, slug, `Tool ${slug}`, priceCents],
  );
  return id;
}

async function addFile(tool: string, name = "first"): Promise<string> {
  const id = randomUUID();
  await admins(
    `insert into $S.hub_files (id, tool_id, note, storage_path, size_bytes, mime_type)
     values ($1, $2, $3, $4, 2048, '${XLSX}')`,
    [id, tool, name, `${tool}/files/${id}.xlsx`],
  );
  await server("select $S.finish_hub_file($1)", [id]);
  return id;
}

async function addPicture(tool: string): Promise<string> {
  const id = randomUUID();
  await admins(
    `insert into $S.hub_pictures (id, tool_id, name, alt, storage_path, size_bytes, mime_type)
     values ($1, $2, 'Summary', 'The summary sheet', $3, 1024, 'image/png')`,
    [id, tool, `${tool}/pictures/${id}.png`],
  );
  await server("select $S.finish_hub_picture($1, 1200, 800)", [id]);
  return id;
}

const setStatus = (tool: string, status: string) =>
  admins("update $S.hub_tools set status = $2 where id = $1", [tool, status]);

async function published(slug: string, priceCents = 0) {
  const tool = await addTool(slug, priceCents);
  const file = await addFile(tool);
  const picture = await addPicture(tool);
  await setStatus(tool, "published");
  return { tool, file, picture };
}

let reference = 0;
async function order(tool: string, changes: Record<string, unknown> = {}) {
  const token = hash();
  const [row] = await admins("select $S.create_hub_order($1::jsonb, $2) as o", [
    {
      tool_id: tool,
      buyer_name: "Musu Kollie",
      buyer_phone: "+231770000012",
      price_cents: 900,
      paid_with: "orange_money",
      reference: `PP2612.${(reference += 1)}`,
      paid_on: "2026-01-15",
      ...changes,
    },
    token,
  ]);
  return { token, ...(row?.o as { id: string; number: string; expires_at: string }) };
}

const freeFile = (slug: string) => server("select * from $S.hub_free_download($1)", [slug]);
const spendLink = (token: string) => server("select * from $S.hub_link_download($1)", [token]);
const linkState = async (token: string) =>
  ((await server("select $S.hub_link($1) as l", [token]))[0]?.l ?? null) as Row | null;

beforeAll(async () => {
  await migrateSchema(sql, schema, "admin");
  admin = await verifiedAdmin(sql, keys, schema, "hub", users);
  outsider = await createTestUser(keys, testEmail("hub-outsider"), "Outsider-Test-2026!");
  users.push(outsider);
});

afterAll(async () => {
  await sql`delete from storage.buckets where id = ${`${schema}_hub`}`.catch(() => undefined);
  await dropSchemas(sql, schema);
  await deleteTestUsers(keys, ...users);
  await sql.end();
});

describe("who can reach the Business Hub's records", () => {
  it("gives a visitor no table and no function", async () => {
    await published("visitor-tool");
    for (const table of TABLES) {
      await expect(
        sql.begin(async (tx) => {
          await tx.unsafe("set local role anon");
          await tx.unsafe(`select * from ${schema}.${table}`);
        }),
      ).rejects.toThrow(/permission denied/);
    }
    for (const call of [
      "hub_published()",
      "hub_free_download('visitor-tool')",
      `hub_link('${hash()}')`,
      `hub_link_download('${hash()}')`,
      `create_hub_order('{}'::jsonb, '${hash()}')`,
    ]) {
      await expect(
        sql.begin(async (tx) => {
          await tx.unsafe("set local role anon");
          await tx.unsafe(`select ${schema}.${call}`);
        }),
      ).rejects.toThrow(/permission denied/);
    }
  });

  it("shows nothing to a signed-in account that is not an admin, or before the code", async () => {
    const { tool } = await published("outsider-tool", 900);
    await order(tool);
    for (const table of ["hub_tools", "hub_files", "hub_pictures", "hub_orders", "hub_downloads"]) {
      const rows = await asUser(sql, outsider, (tx) =>
        tx.unsafe(`select * from ${schema}.${table}`),
      );
      expect(rows, table).toHaveLength(0);
      const unverified = await runAs(sql, { ...admin, sessionId: randomUUID() }, (tx) =>
        tx.unsafe(`select * from ${schema}.${table}`),
      );
      expect(unverified, table).toHaveLength(0);
    }
    for (const call of [
      `create_hub_order('{}'::jsonb, '${hash()}')`,
      `create_hub_preview('${tool}', '${hash()}')`,
      `renew_hub_link('${tool}', '${hash()}')`,
      `refund_hub_order('${tool}', 'a reason')`,
    ]) {
      await expect(
        asUser(sql, outsider, (tx) => tx.unsafe(`select ${schema}.${call}`)),
        call,
      ).rejects.toThrow(/do not have permission/);
    }
    await expect(
      asUser(sql, outsider, (tx) =>
        tx.unsafe(`insert into ${schema}.hub_tools (slug, title) values ('not-mine', 'Not mine')`),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("keeps the tables away from the website's server, which has only its functions", async () => {
    for (const table of TABLES) {
      await expect(server(`select * from $S.${table}`), table).rejects.toThrow(/permission denied/);
    }
  });

  it("keeps the server's functions and a link's hash away from an admin", async () => {
    for (const call of [
      "hub_published()",
      "hub_free_download('visitor-tool')",
      "purge_hub_buyers()",
    ]) {
      await expect(admins(`select $S.${call}`), call).rejects.toThrow(/permission denied/);
    }
    await expect(admins("select token_hash from $S.hub_links")).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      admins("update $S.hub_files set is_current = true, version = 9, uploaded_at = now()"),
    ).rejects.toThrow(/permission denied/);
  });

  it("stores the files in a private bucket with a size limit", async () => {
    const [bucket] = await sql`
      select public, file_size_limit::int as size, allowed_mime_types as types
      from storage.buckets where id = ${`${schema}_hub`}`;
    expect(bucket).toMatchObject({ public: false, size: 20971520 });
    expect(bucket?.types).toHaveLength(4);
  });
});

describe("publishing", () => {
  it("names what is missing, then publishes", async () => {
    const id = randomUUID();
    await admins("insert into $S.hub_tools (id, slug, title) values ($1, 'steps-tool', 'Steps')", [
      id,
    ]);
    await expect(setStatus(id, "published")).rejects.toThrow(
      "Visitors cannot see this tool without: one line, a description, a file, a picture",
    );
    await admins("update $S.hub_tools set line = 'A line', description = 'Words' where id = $1", [
      id,
    ]);
    await addFile(id);
    await expect(setStatus(id, "published")).rejects.toThrow("without: a picture");
    await addPicture(id);
    await setStatus(id, "published");
    const [list] = await server("select $S.hub_published() as t");
    const tool = (list?.t as Row[]).find((t) => t.slug === "steps-tool");
    expect(tool).toMatchObject({ title: "Steps", price_cents: 0, file: { size_bytes: 2048 } });
    // Where files are stored is never part of what a page gets.
    expect(JSON.stringify(list)).not.toMatch(/storage_path|\/files\/|\/pictures\//);
  });

  it("does not let a published tool lose its texts, file or last picture", async () => {
    const { tool, picture } = await published("keeps-tool");
    await expect(admins("update $S.hub_tools set line = '' where id = $1", [tool])).rejects.toThrow(
      "without: one line",
    );
    await expect(admins("delete from $S.hub_pictures where id = $1", [picture])).rejects.toThrow(
      "A published tool needs a picture",
    );
    await addPicture(tool);
    await admins("delete from $S.hub_pictures where id = $1", [picture]);
    // A checked version cannot be deleted by anyone (row-level security hides it from delete).
    await admins("delete from $S.hub_files where tool_id = $1", [tool]);
    expect(await admins("select id from $S.hub_files where tool_id = $1", [tool])).toHaveLength(1);
  });

  it("keeps at most four pictures and one current version", async () => {
    const { tool } = await published("many-tool");
    for (let i = 0; i < 3; i += 1) await addPicture(tool);
    await expect(addPicture(tool)).rejects.toThrow("at most four pictures");
    await addFile(tool, "second");
    const files = await admins(
      "select version, is_current from $S.hub_files where tool_id = $1 order by version",
      [tool],
    );
    expect(files).toEqual([
      { version: 1, is_current: false },
      { version: 2, is_current: true },
    ]);
  });

  it("fixes the address after the first publishing and never gives it to another tool", async () => {
    const { tool } = await published("fixed-tool");
    await expect(
      admins("update $S.hub_tools set slug = 'other-address' where id = $1", [tool]),
    ).rejects.toThrow("The address cannot change");
    await expect(admins("delete from $S.hub_tools where id = $1", [tool])).rejects.toThrow(
      "Hide this tool before you delete it",
    );
    await setStatus(tool, "hidden");
    await expect(
      admins("update $S.hub_tools set slug = 'other-address' where id = $1", [tool]),
    ).rejects.toThrow("The address cannot change");
    await admins("delete from $S.hub_tools where id = $1", [tool]);
    await expect(addTool("fixed-tool")).rejects.toThrow("belonged to a tool that was deleted");
    const draft = await addTool("draft-address");
    await expect(
      admins("update $S.hub_tools set slug = 'fixed-tool' where id = $1", [draft]),
    ).rejects.toThrow("belonged to a tool that was deleted");
    // A draft was never public, so its address is free again.
    await admins("delete from $S.hub_tools where id = $1", [draft]);
    await addTool("draft-address");
  });
});

describe("downloads", () => {
  it("gives the file of a free, published tool and counts it", async () => {
    const { tool, file } = await published("free-tool");
    expect(await freeFile("free-tool")).toEqual([
      { storage_path: `${tool}/files/${file}.xlsx`, file_name: "free-tool.xlsx" },
    ]);
    await freeFile("free-tool");
    expect(
      await admins("select downloads from $S.hub_downloads where tool_id = $1", [tool]),
    ).toEqual([{ downloads: 2 }]);
  });

  it("gives nothing for a paid, draft, hidden, repriced or unknown tool", async () => {
    await published("paid-tool", 900);
    expect(await freeFile("paid-tool")).toHaveLength(0);
    const draft = await addTool("draft-tool");
    await addFile(draft);
    expect(await freeFile("draft-tool")).toHaveLength(0);
    const { tool } = await published("changing-tool");
    expect(await freeFile("changing-tool")).toHaveLength(1);
    await admins("update $S.hub_tools set price_cents = 500 where id = $1", [tool]);
    expect(await freeFile("changing-tool")).toHaveLength(0);
    await admins("update $S.hub_tools set price_cents = 0, status = 'hidden' where id = $1", [
      tool,
    ]);
    expect(await freeFile("changing-tool")).toHaveLength(0);
    for (const guess of ["", "nothing-here", "PAID-TOOL", "%", "paid-tool' or true --"]) {
      expect(await freeFile(guess), guess).toHaveLength(0);
    }
  });

  it("shows a picture of a published tool only, or with the preview link of its own tool", async () => {
    const { tool, picture } = await published("picture-tool");
    const show = (id: string, token: string | null = null) =>
      server("select * from $S.hub_picture($1, $2)", [id, token]);
    expect(await show(picture)).toHaveLength(1);
    await setStatus(tool, "hidden");
    expect(await show(picture)).toHaveLength(0);

    const token = hash();
    await admins("select $S.create_hub_preview($1, $2)", [tool, token]);
    expect(await show(picture, token)).toHaveLength(1);
    const other = await addPicture(await addTool("other-draft"));
    expect(await show(other, token)).toHaveLength(0);
    const [seen] = await server("select $S.hub_preview($1) as t", [token]);
    expect(seen?.t).toMatchObject({ slug: "picture-tool" });
    expect((await server("select $S.hub_preview($1) as t", [hash()]))[0]?.t).toBeNull();
    await owner("update $S.hub_previews set expires_at = now() - interval '1 second'");
    expect((await server("select $S.hub_preview($1) as t", [token]))[0]?.t).toBeNull();
    expect(await show(picture, token)).toHaveLength(0);
  });
});

describe("orders and personal links", () => {
  it("makes a numbered order with a link for 7 days and 5 downloads", async () => {
    const { tool, file } = await published("sold-tool", 900);
    const made = await order(tool);
    expect(made.number).toMatch(/^BH-\d{2}-\d{2}-\d{3}$/);
    const days = (new Date(made.expires_at).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.99);
    expect(days).toBeLessThanOrEqual(7.01);

    // Opening the page, however often, uses nothing up.
    for (let i = 0; i < 7; i += 1) {
      expect(await linkState(made.token)).toMatchObject({ state: "ready", left: 5 });
    }
    for (let i = 0; i < 5; i += 1) {
      expect(await spendLink(made.token)).toEqual([
        { storage_path: `${tool}/files/${file}.xlsx`, file_name: "sold-tool.xlsx" },
      ]);
    }
    expect(await spendLink(made.token)).toHaveLength(0);
    expect(await linkState(made.token)).toMatchObject({ state: "used", left: 0 });
  });

  it("never gives more than five files when the button is pressed many times at once", async () => {
    const { tool } = await published("busy-tool", 900);
    const { token } = await order(tool);
    const results = await Promise.all(Array.from({ length: 12 }, () => spendLink(token)));
    expect(results.filter((rows) => rows.length === 1)).toHaveLength(5);
  });

  it("gives nothing for a guess, an old link, an expired one or a refunded order", async () => {
    const { tool } = await published("strict-tool", 900);
    expect(await spendLink(hash())).toHaveLength(0);
    expect(await linkState(hash())).toBeNull();

    const first = await order(tool);
    const second = hash();
    await admins("select $S.renew_hub_link($1, $2)", [first.id, second]);
    expect(await spendLink(first.token)).toHaveLength(0);
    expect(await linkState(first.token)).toBeNull();
    expect(await spendLink(second)).toHaveLength(1);

    await owner("update $S.hub_links set expires_at = now() where order_id = $1", [first.id]);
    expect(await spendLink(second)).toHaveLength(0);
    expect(await linkState(second)).toMatchObject({ state: "expired" });

    const third = hash();
    await admins("select $S.renew_hub_link($1, $2)", [first.id, third]);
    expect(await linkState(third)).toMatchObject({ state: "ready", left: 5 });
    await expect(admins("select $S.refund_hub_order($1, ' ')", [first.id])).rejects.toThrow(
      "Write the reason",
    );
    await admins("select $S.refund_hub_order($1, 'It did not open')", [first.id]);
    expect(await spendLink(third)).toHaveLength(0);
    expect(await linkState(third)).toMatchObject({ state: "refunded" });
    await expect(admins("select $S.renew_hub_link($1, $2)", [first.id, hash()])).rejects.toThrow(
      "This order was refunded",
    );
    await expect(admins("select $S.refund_hub_order($1, 'Again')", [first.id])).rejects.toThrow(
      "already refunded",
    );
  });

  it("uses a payment reference once, however it is written, also at the same moment", async () => {
    const { tool } = await published("reference-tool", 900);
    const { number } = await order(tool, { reference: "MP 99.881-A" });
    await expect(order(tool, { reference: "mp99881a" })).rejects.toThrow(
      `already used in order ${number}`,
    );
    const both = await Promise.allSettled([
      order(tool, { reference: "TWICE-1" }),
      order(tool, { reference: "twice 1" }),
    ]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await expect(order(tool, { reference: "..." })).rejects.toThrow();
  });

  it("refuses a free amount, a future date, a bad number and a tool never published", async () => {
    const { tool } = await published("checks-tool", 900);
    await expect(order(tool, { price_cents: 0 })).rejects.toThrow(/check constraint/);
    await expect(order(tool, { paid_on: "2999-01-01" })).rejects.toThrow("in the future");
    await expect(order(tool, { buyer_phone: "0770000012" })).rejects.toThrow(/check constraint/);
    await expect(order(await addTool("unsold-draft", 900))).rejects.toThrow("never published");
  });

  it("sends buyers the newest version and shows who still has an older one", async () => {
    const { tool, file } = await published("versions-tool", 900);
    const { id, token } = await order(tool);
    const newer = await addFile(tool, "corrected");
    const has = () => admins("select file_id from $S.hub_links where order_id = $1", [id]);
    expect(await has()).toEqual([{ file_id: file }]);
    expect((await spendLink(token))[0]?.storage_path).toContain(newer);
    expect(await has()).toEqual([{ file_id: newer }]);
  });

  it("keeps a sold tool: it can be hidden, buyers' links go on, and it cannot be deleted", async () => {
    const { tool } = await published("kept-tool", 900);
    const { token } = await order(tool);
    await setStatus(tool, "hidden");
    expect(await spendLink(token)).toHaveLength(1);
    await expect(admins("delete from $S.hub_tools where id = $1", [tool])).rejects.toThrow(
      "it can only be hidden",
    );
  });

  it("adds up downloads and money for each tool, without refunds, for admins only", async () => {
    const { tool } = await published("totals-tool", 900);
    const { id, token } = await order(tool);
    await order(tool, { price_cents: 700, paid_on: new Date().toISOString().slice(0, 10) });
    await spendLink(token);
    await admins("select $S.refund_hub_order($1, 'It did not open')", [id]);
    const totals = "select * from $S.hub_totals() where tool_id = $1";
    expect(await admins(totals, [tool])).toEqual([
      {
        tool_id: tool,
        downloads: 1,
        downloads_30: 1,
        orders: 2,
        orders_30: 1,
        received_cents: 700,
        received_30_cents: 700,
        refunded_cents: 900,
      },
    ]);
    const rows = await asUser(sql, outsider, (tx) =>
      tx.unsafe(`select * from ${schema}.hub_totals()`),
    );
    expect(rows).toHaveLength(0);
  });

  it("lets an admin correct a buyer's number, not the money", async () => {
    const { tool } = await published("correct-tool", 900);
    const { id } = await order(tool);
    await admins("update $S.hub_orders set buyer_phone = '+231886000011' where id = $1", [id]);
    for (const change of ["price_cents = 1", "reference = 'X-123'", "status = 'refunded'"]) {
      await expect(
        admins(`update $S.hub_orders set ${change} where id = $1`, [id]),
        change,
      ).rejects.toThrow(/permission denied/);
    }
    await expect(admins("delete from $S.hub_orders where id = $1", [id])).rejects.toThrow(
      /permission denied/,
    );
  });
});

describe("the activity log and buyers' details", () => {
  it("records changes in their own area, without the buyer or the link", async () => {
    const { tool } = await published("logged-tool", 900);
    const { id, token } = await order(tool, { buyer_name: "Kebeh Flomo Logged" });
    const events = await owner(
      "select area, before, after, table_name from $S.audit_events where record_id = $1 or after ->> 'order_id' = $1",
      [id],
    );
    expect(events.map((e) => e.table_name).sort()).toEqual(["hub_links", "hub_orders"]);
    expect(new Set(events.map((e) => e.area))).toEqual(new Set(["hub"]));
    const [all] = await owner("select string_agg(e::text, ' ') as t from $S.audit_events e");
    expect(all?.t).not.toContain("Kebeh Flomo Logged");
    expect(all?.t).not.toContain("+231770000012");
    expect(all?.t).not.toContain(token);
  });

  it("removes a buyer's name and number after two years and keeps the order", async () => {
    const { tool } = await published("old-tool", 900);
    const old = await order(tool);
    const recent = await order(tool);
    await owner(
      "update $S.hub_orders set created_at = now() - interval '2 years 1 day' where id = $1",
      [old.id],
    );
    expect(await server("select $S.purge_hub_buyers() as n")).toEqual([{ n: 1 }]);
    const rows = await admins(
      "select id, buyer_name, buyer_phone, price_cents from $S.hub_orders where tool_id = $1",
      [tool],
    );
    expect(rows.find((r) => r.id === old.id)).toMatchObject({
      buyer_name: null,
      buyer_phone: null,
      price_cents: 900,
    });
    expect(rows.find((r) => r.id === recent.id)).toMatchObject({ buyer_name: "Musu Kollie" });
    expect(await server("select $S.purge_hub_buyers() as n")).toEqual([{ n: 0 }]);
  });
});
