// The staff activity of the last days in the demo, made from the sample records themselves: the
// seed is not logged, so without this the page would be empty every morning.
import { type SeedContext, userId } from "./seed.ts";

export async function seedClinicActivity(ctx: SeedContext): Promise<void> {
  const { tx, schema: s } = ctx;
  const log = (query: string, params: string[] = []) =>
    tx.unsafe(
      `insert into ${s}.audit_events (created_at, actor_id, action, table_name, record_id, before, after) ${query}`,
      params,
    );
  /** A new record, written by `who` at the moment in the column `at`. */
  const made = (table: string, at: string, who: string, days: number, only = "true") =>
    log(
      `select t.${at}, ${who}, 'create', '${table}', t.id::text, null, to_jsonb(t)
       from ${s}.${table} t
       where t.${at} between now() - interval '${days} days' and now() and ${only}`,
    );
  /** A later step of a record: \`changed\` is what it said before. */
  const step = (table: string, at: string, who: string, days: number, changed: string) =>
    log(
      `select t.${at}, ${who}, 'update', '${table}', t.id::text, to_jsonb(t) || '${changed}', to_jsonb(t)
       from ${s}.${table} t where t.${at} between now() - interval '${days} days' and now()`,
    );

  await made("patients", "created_at", "t.created_by", 10);
  await made("queue_entries", "arrived_at", "t.created_by", 3);
  await made(
    "appointments",
    "created_at",
    "t.created_by",
    7,
    "t.created_by is not null and t.booking_id is null",
  );
  // Patients book online without an account.
  await made("bookings", "created_at", "null::uuid", 14);
  await made("encounters", "opened_at", "t.clinician_id", 4);
  await step(
    "encounters",
    "closed_at",
    "t.clinician_id",
    4,
    '{"status": "open", "closed_at": null}',
  );
  await made("payments", "received_at", "t.received_by", 14, "t.status = 'posted'");
  await made("bill_reductions", "created_at", "t.created_by", 60, "t.kind = 'discount'");
  await log(
    `select t.asked_at, t.asked_by, 'create', 'refunds', t.id::text, null,
       to_jsonb(t) || '{"status": "waiting", "decided_by": null, "decided_at": null, "decision_note": null}'
     from ${s}.refunds t where t.asked_at < now()`,
  );
  await step("refunds", "decided_at", "t.decided_by", 60, '{"status": "waiting"}');
  await made("treatment_plans", "created_at", "t.doctor_id", 30);
  await made("admissions", "asked_at", "t.doctor_id", 14);
  await step("admissions", "left_at", "t.left_by", 14, '{"left_at": null}');
  await made("deliveries", "received_at", "t.received_by", 60);

  // Who opened which record, and one correction with its old and new value.
  await log(
    `select e.opened_at + interval '20 seconds', e.clinician_id, 'view', 'patients', e.patient_id::text, null, null
     from ${s}.encounters e where e.opened_at between now() - interval '4 days' and now() - interval '1 minute'`,
  );
  await log(
    `select now() - interval '26 hours', $1::uuid, 'update', 'patients', p.id::text,
       to_jsonb(p) || '{"phone": "+231 77 010 0199"}', to_jsonb(p)
     from ${s}.patients p where p.phone is not null and p.died_on is null order by p.patient_number limit 1`,
    [userId(ctx, "reception")],
  );
}
