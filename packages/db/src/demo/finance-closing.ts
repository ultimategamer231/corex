// The part of the Finance demo about closing: every month up to the one before last but one is closed, each a
// few days after it ended, the next one is ready to close, and an entry for the end of a year waits for the
// Owner.
import { randomUUID } from "node:crypto";
import type { Month } from "./finance-bank.ts";
import { asUser, type SeedContext } from "./seed.ts";

export async function seedClosing(
  ctx: SeedContext,
  use: {
    accountant: string;
    cat: (name: string) => string;
    /** The last month to close and the one that is ready. */
    months: [closed: Month, ready: Month];
  },
): Promise<void> {
  const { tx, schema: s } = ctx;
  const [last, ready] = use.months;
  // The clock the seed runs with: a test builds the demo on other days.
  const [now] = await tx.unsafe<{ clock: string }[]>(
    "select coalesce(current_setting('corex.clock', true), '') as clock",
  );
  const at = (time: string) => tx.unsafe("select set_config('corex.clock', $1, true)", [time]);
  const [found] = await tx.unsafe<{ first: string; year_end: string | null; owed: string }[]>(
    `select date_trunc('month', b.books_start)::date::text as first,
       (select max(y.ends_on)::text from ${s}.business_years y where y.ends_on < $1) as year_end,
       (select id from ${s}.chart_accounts where key = 'estimated_costs') as owed
     from ${s}.business b`,
    [ready.from],
  );
  if (!found) throw new Error("The books are not started");
  /** A cost whose bill is still to come. */
  const write = (kind: string, date: string, memo: string, category: string, amount: number) =>
    tx.unsafe(`select ${s}.write_entry($1, $2::text::jsonb)`, [
      randomUUID(),
      JSON.stringify({
        kind,
        date,
        memo,
        back: kind === "normal",
        lines: [
          { account: use.cat(category), debit: amount },
          { account: found.owed, credit: amount },
        ],
      }),
    ]);

  await asUser(ctx, use.accountant, async () => {
    const months = await tx.unsafe<{ month: string; closing: string }[]>(
      `select g::date::text as month, (g + interval '1 month 5 days')::date::text as closing
       from generate_series($1::timestamp, $2::timestamp, interval '1 month') g order by 1`,
      [found.first, last.from],
    );
    for (const { month, closing } of months) {
      await at(`${closing} 16:20:00+00`);
      const open = await tx.unsafe<{ key: string }[]>(
        `select what || coalesce(':' || id, '') as key from ${s}.closing_check($1) where state = 'open'`,
        [month],
      );
      await tx.unsafe(
        `select ${s}.close_month($1, (${s}.month_now($1) ->> 'seen')::bigint, $2::text::jsonb)`,
        [month, JSON.stringify(Object.fromEntries(open.map((c) => [c.key, "Compared on paper"])))],
      );
    }
    await at(now?.clock ?? "");
    await write(
      "normal",
      ready.to,
      "Electricity, the bill comes later",
      "Electricity and water",
      14_000,
    );
    // What the outside accountant sent for the last year that is over.
    if (found.year_end)
      await write(
        "year_end",
        found.year_end,
        `Checking the books of ${found.year_end.slice(0, 4)}, bill to come`,
        "Licences and fees",
        180_000,
      );
  });
}
