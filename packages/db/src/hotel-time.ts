// Sample stays need a past: guests who came yesterday, a week of closed days. Every time rule of
// Corex Hotel asks the function clock(), so sample data is made by moving that clock and then
// using the same functions as the pages. Never for a real hotel: only fixtures and demos call it.
import type { Sql, TransactionSql } from "postgres";

type Value = string | number | boolean | null;
export type HotelTime = {
  /** The hotel's real day. Before six in the morning it is still the day before. */
  today: string;
  /** Moves the clock: whole days from today and a time, for example (-1, "15:00"). */
  at: (day: number, time: string) => Promise<void>;
  /** Runs `query` as this member; `$s` is the schema. Returns the first column of the first row. */
  as: (user: string, query: string, values?: (Value | object)[]) => Promise<string>;
  /** Plain SQL, for what no member may do. */
  raw: (query: string, values?: Value[]) => Promise<void>;
};

export async function travel(
  sql: Sql,
  schema: string,
  run: (time: HotelTime) => Promise<void>,
): Promise<void> {
  await sql.begin(async (tx) => {
    const [clock] = await tx.unsafe<{ source: string }[]>(
      `select pg_get_functiondef('${schema}.clock()'::regprocedure) as source`,
    );
    if (!clock) throw new Error(`${schema} has no clock`);
    await tx.unsafe(
      `create or replace function ${schema}.clock()
       returns timestamptz language sql stable security definer set search_path = '' as $$
         select coalesce(nullif(current_setting('corex.clock', true), '')::timestamptz, now());
       $$`,
    );
    const [day] = await tx.unsafe<{ today: string }[]>(`select ${schema}.today()::text as today`);
    await run(steps(tx, schema, day?.today ?? ""));
    await tx.unsafe(clock.source);
    // Rules that wait until the end of a transaction are checked here, not somewhere later.
    await tx.unsafe("set constraints all immediate");
  });
}

function steps(tx: TransactionSql, schema: string, today: string): HotelTime {
  const fill = (query: string) => query.replaceAll("$s", schema);
  return {
    today,
    async at(day, time) {
      await tx.unsafe(
        `select set_config('corex.clock',
           (($3::date + $1::int + $2::time) at time zone 'Africa/Monrovia')::text, true)`,
        [day, time, today],
      );
    },
    async as(user, query, values = []) {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: user, role: "authenticated" })}, true)`;
      const [row] = await tx.unsafe<Record<string, unknown>[]>(fill(query), values as never[]);
      return String(Object.values(row ?? {})[0] ?? "");
    },
    async raw(query, values = []) {
      await tx.unsafe(fill(query), values);
    },
  };
}
