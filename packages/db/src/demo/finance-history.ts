// What the people of the demo did in the last weeks, for the page "Who did what". The records are
// made in one moment by the nightly rebuild, so each step gets the day of its record and an hour of
// a working day.
import type { SeedContext } from "./seed.ts";

export async function seedFinanceActivity({ tx, schema: s, users }: SeedContext): Promise<void> {
  const who = (slug: string) => {
    const id = users[slug];
    if (!id) throw new Error(`The demo has no ${slug}.`);
    return id;
  };
  const [owner, accountant, staff] = [who("owner"), who("accountant"), who("staff")];
  // A time between 8 and 17 that is always the same for a record, and never later than now.
  const at = (day: string, id: string) =>
    `least((${day})::timestamp at time zone 'UTC' + interval '8 hours' + make_interval(mins => (('x' || substr(md5(${id}::text), 1, 6))::bit(24)::int % 540)), now() - interval '5 minutes')`;
  const recent = (day: string) => `${day} > ${s}.business_today() - 45`;
  const made: [table: string, day: string, by: string, only?: string][] = [
    [
      "money_entries",
      "t.entry_date",
      "coalesce(t.created_by, $1::uuid)",
      "t.for_kind in ('direct', 'payroll', 'payroll_due', 'staff_loan', 'tax')",
    ],
    ["sales_invoices", "t.issue_date", "coalesce(t.created_by, $1::uuid)", "t.number is not null"],
    ["quotes", "t.issue_date", "coalesce(t.created_by, $1::uuid)", "t.number is not null"],
    ["bills", "t.bill_date", "coalesce(t.created_by, $1::uuid)", "t.status <> 'draft'"],
    ["credit_notes", "t.issue_date", "coalesce(t.created_by, $1::uuid)"],
    ["tax_returns", "t.filed_on", "$1::uuid"],
    ["cash_counts", "t.day", "$1::uuid"],
    ["bank_reports", "(t.up_to + 2)", "$1::uuid"],
    ["purchase_orders", "t.order_date", "$1::uuid", "t.number is not null"],
    ["deliveries", "t.came_on", "coalesce(t.created_by, $1::uuid)"],
    ["stock_counts", "t.counted_on", "coalesce(t.created_by, $1::uuid)"],
    ["stock_changes", "t.changed_on", "coalesce(t.created_by, $1::uuid)"],
  ];
  for (const [table, day, by, only = "true"] of made)
    await tx.unsafe(
      `insert into ${s}.audit_events (actor_id, action, table_name, record_id, after, created_at)
       select ${by}, 'create', '${table}', t.id::text, to_jsonb(t), ${at(day, "t.id")}
       from ${s}.${table} t where ${recent(day)} and ${only}`,
      by.includes("$1") ? [accountant] : [],
    );
  await tx.unsafe(
    `insert into ${s}.audit_events (actor_id, action, table_name, record_id, after, created_at)
     select $1::uuid, 'create', 'sales_payments', t.id::text, to_jsonb(t), ${at("m.entry_date", "t.id")}
     from ${s}.sales_payments t join ${s}.money_entries m on m.id = t.id where ${recent("m.entry_date")}`,
    [accountant],
  );
  // The Owner approved the last payrolls.
  await tx.unsafe(
    `insert into ${s}.audit_events (actor_id, action, table_name, record_id, before, after, created_at)
     select $1::uuid, 'approve', 'payroll_runs', t.id::text, to_jsonb(t) || '{"status": "draft"}', to_jsonb(t) || '{"status": "approved"}',
       ${at("(t.period_month + 27)", "t.id")}
     from ${s}.payroll_runs t where t.status <> 'draft' and ${recent("(t.period_month + 27)")}`,
    [owner],
  );
  await tx.unsafe(
    `insert into ${s}.audit_events (actor_id, action, table_name, record_id, before, after, created_at)
     select $1::uuid, 'update', 'months', t.month::text, to_jsonb(t) || '{"state": "open"}', to_jsonb(t), t.closed_at
     from ${s}.months t where t.state = 'closed' and t.closed_at is not null`,
    [accountant],
  );
  // Money that was written down twice and cancelled again.
  await tx.unsafe(
    `insert into ${s}.audit_events (actor_id, action, table_name, record_id, before, after, reason, created_at)
     select $1::uuid, 'void', 'money_entries', t.id::text, to_jsonb(t) || '{"status": "posted"}', to_jsonb(t), t.void_reason,
       least(${at("t.entry_date", "t.id")} + interval '1 hour', now() - interval '4 minutes')
     from ${s}.money_entries t where t.status = 'void'`,
    [accountant],
  );
  // Payment runs: prepared by the accountant, approved by the Owner. The database has the time of each step.
  await tx.unsafe(
    `insert into ${s}.audit_events (actor_id, action, table_name, record_id, before, after, created_at)
     select st.person_id, case when st.step = 'prepared' then 'create' else 'update' end, 'payment_runs', t.id::text,
       case when st.step = 'approved' then to_jsonb(t) || '{"state": "waiting"}' end,
       to_jsonb(t) || case when st.step = 'prepared' then '{"state": "waiting"}' else '{"state": "approved"}' end::jsonb, st.at
     from ${s}.payment_runs t join ${s}.payment_run_steps st on st.run_id = t.id and st.step in ('prepared', 'approved')`,
  );
  await tx.unsafe(
    `insert into ${s}.audit_events (actor_id, action, table_name, record_id, after, created_at)
     select t.created_by, 'create', 'payee_details', t.id::text, to_jsonb(t), t.created_at
     from ${s}.payee_details t where t.state = 'waiting'`,
  );
  // Files somebody took out.
  const files: [by: string, days: number, what: string, format: string][] = [
    [accountant, 3, "Profit and loss", "pdf"],
    [owner, 11, "Who owes us", "xlsx"],
  ];
  for (const [by, days, what, format] of files)
    await tx.unsafe(
      `insert into ${s}.audit_events (actor_id, action, table_name, record_id, after, created_at)
       select $1::uuid, 'create', 'exports', gen_random_uuid()::text,
         jsonb_build_object('what', $2::text, 'format', $3::text, 'from_date', d.day, 'to_date', d.day), ${at("d.day", "$2::text")}
       from (select ${s}.business_today() - ${days} as day) d`,
      [by, what, format],
    );
  // Small changes, each with what it was before.
  const changes: [table: string, by: string, days: number, pick: string, was: string][] = [
    [
      "counterparties",
      staff,
      9,
      "t.phone is not null order by t.name limit 1",
      `{"phone": "0777 100 100"}`,
    ],
    [
      "counterparties",
      accountant,
      16,
      "t.address is not null order by t.name desc limit 1",
      `{"address": null}`,
    ],
    [
      "items",
      accountant,
      12,
      "t.price_minor > 1000 order by t.name limit 1",
      `{"price_minor": 900}`,
    ],
  ];
  for (const [table, by, days, pick, was] of changes)
    await tx.unsafe(
      `insert into ${s}.audit_events (actor_id, action, table_name, record_id, before, after, created_at)
       select $1::uuid, 'update', '${table}', t.id::text, to_jsonb(t) || '${was}'::jsonb, to_jsonb(t), ${at(`${s}.business_today() - ${days}`, "t.id")}
       from ${s}.${table} t where ${pick}`,
      [by],
    );
}
