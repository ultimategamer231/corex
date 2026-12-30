// A small business for the database tests of Corex Finance: every role, books that have
// started, and a clock the test can move.
import { randomUUID } from "node:crypto";
import type { Sql, TransactionSql } from "postgres";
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

const PEOPLE = {
  owner: "owner",
  admin: "admin",
  accountant: "accountant",
  staff: "staff",
  staff2: "staff",
  auditor: "auditor",
  /** Signed in, but not a member of this business. */
  outsider: null,
} as const;
export type Person = keyof typeof PEOPLE;
export const EVERYBODY = Object.keys(PEOPLE) as Person[];
export type Row = Record<string, unknown>;

/** Friday 15 January 2027, 14:20 in Monrovia (which is UTC). */
export const NOW = "2027-01-15 14:20+00";

type Start = {
  kind?: string;
  country?: string;
  currency?: string;
  timeZone?: string;
  firstMonth?: number;
  start?: string;
};

export async function openBusiness(prefix: string, start: Start = {}) {
  const sql = testDb();
  // "At the same moment" needs several connections; they open when they are first used.
  const others = Array.from({ length: 10 }, () => testDb());
  let turn = 0;
  const keys = localKeys();
  const s = uniqueSchema(prefix);
  await migrateSchema(sql, s, "finance");
  await sql.unsafe(
    `insert into ${s}.settings (org_name, base_currency) values ('Test Traders', 'USD');
     create table ${s}.test_clock (at timestamptz not null);
     alter table ${s}.test_clock enable row level security;
     revoke all on ${s}.test_clock from authenticated, service_role;
     insert into ${s}.test_clock values ('${NOW}');
     create or replace function ${s}.clock() returns timestamptz
       language sql stable security definer set search_path = '' as $$
         select coalesce(nullif(current_setting('corex.clock', true), '')::timestamptz, at)
         from ${s}.test_clock $$;`,
  );
  const users = {} as Record<Person, string>;
  await Promise.all(
    EVERYBODY.map(async (who) => {
      users[who] = await createTestUser(keys, testEmail(`fin-${who}`), "Test@2026pass");
    }),
  );
  for (const who of EVERYBODY) {
    const role = PEOPLE[who];
    if (role)
      await sql.unsafe(
        `insert into ${s}.memberships (user_id, role, display_name) values ($1, $2, $3)`,
        [users[who], role, who],
      );
  }

  const as = <T>(who: Person, fn: (tx: TransactionSql) => Promise<T>) =>
    asUser(sql, users[who], fn);
  /** The same, on a connection of its own. */
  const meanwhile = <T>(who: Person, fn: (tx: TransactionSql) => Promise<T>) =>
    asUser(others[turn++ % others.length] as Sql, users[who], fn);
  /** Rows of a query as the server itself (`{s}` is the schema). */
  const rows = <T extends Row = Row>(query: string, params: unknown[] = []) =>
    sql.unsafe<T[]>(query.replaceAll("{s}", s), params as never[]);
  const value = async <T = string>(query: string, params: unknown[] = []): Promise<T> => {
    const [row] = await rows(query, params);
    return (row ? Object.values(row)[0] : undefined) as T;
  };
  /** One function as a person: `call("owner", "use_currency", ["LRD", true])`. */
  const call = async <T = unknown>(who: Person, fn: string, args: unknown[] = []): Promise<T> =>
    as(who, async (tx) => {
      const marks = args.map((_a, i) => `$${i + 1}`).join(", ");
      const [row] = await tx.unsafe<Row[]>(`select ${s}.${fn}(${marks}) as v`, args as never[]);
      return row?.v as T;
    });
  const setClock = (at: string) => rows("update {s}.test_clock set at = $1::timestamptz", [at]);

  const startBooks = (o: Start = {}) => {
    const v = { ...start, ...o };
    return call("owner", "start_books", [
      v.kind ?? "shop",
      v.country ?? "LR",
      v.currency ?? "USD",
      v.timeZone ?? "Africa/Monrovia",
      v.firstMonth ?? 1,
      v.start ?? "2026-01-01",
    ]);
  };
  await startBooks();

  const account = (key: string) => value(`select id from {s}.chart_accounts where key = $1`, [key]);
  /** Books an entry the way the functions of the documents do. */
  const book = async (
    lines: Row[],
    o: { date?: string; kind?: string; id?: string; source?: string; db?: Sql } = {},
  ): Promise<string> => {
    const [row] = await (o.db ?? sql).unsafe<{ id: string }[]>(
      `select ${s}.book($1, $2, $3, $4::text::jsonb) as id`,
      [
        o.date ?? "2026-12-01",
        o.source ?? "test",
        o.id ?? randomUUID(),
        JSON.stringify(lines, (_k, v: unknown) => (typeof v === "bigint" ? v.toString() : v)),
      ],
    );
    return row?.id ?? "";
  };

  const close = async () => {
    await dropSchemas(sql, s);
    await deleteTestUsers(keys, ...Object.values(users));
    await Promise.all([sql, ...others].map((c) => c.end()));
  };
  return {
    sql,
    others,
    s,
    users,
    keys,
    as,
    meanwhile,
    rows,
    value,
    call,
    setClock,
    startBooks,
    account,
    book,
    close,
  };
}
export type Business = Awaited<ReturnType<typeof openBusiness>>;
