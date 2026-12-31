// Public demos (SPEC.md 11.3-11.5): seed volumes, sample records protected from
// visitors, settings and users locked, rate limits, demo passwords kept, and the
// reset wiping visitors' records. Uses the real demo schema names on the local stack.
import { randomUUID } from "node:crypto";
import { DEMO_PASSWORD, DEMOS, signInAccounts } from "@corex/core/demo";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { LOCAL_DATABASE_URL } from "../src/env.ts";
import { resetDemo } from "../src/demo/reset.ts";
import { supabaseAdmin } from "../src/supabase-admin.ts";
import { asUser, localKeys, testDb } from "./helpers.ts";

const sql = testDb();
const keys = localKeys();
const admin = supabaseAdmin({ url: keys.apiUrl, serviceRoleKey: keys.serviceRoleKey });
const c = DEMOS.college.schema;
const h = DEMOS.highschool.schema;
const users: Record<string, string> = {};

async function count(query: string, params: unknown[] = []): Promise<number> {
  const [row] = await sql.unsafe<{ n: string }[]>(
    `select count(*)::text as n from ${query}`,
    params as never[],
  );
  return Number(row?.n ?? 0);
}

async function one<T>(query: string, params: unknown[] = []): Promise<T> {
  const [row] = await sql.unsafe<T[]>(query, params as never[]);
  if (!row) throw new Error(`no row: ${query}`);
  return row;
}

beforeAll(async () => {
  await resetDemo(sql, admin, "college", { exposeLocally: true });
  for (const a of DEMOS.college.accounts) {
    users[a.slug] = (
      await one<{ id: string }>(`select id from auth.users where email = $1`, [a.email])
    ).id;
  }
}, 120_000);

afterAll(async () => {
  await sql.end();
});

describe("college demo seed", () => {
  it("has the sizes SPEC.md 11.4 asks for, all marked as sample records", async () => {
    expect(await count(`${c}.departments`)).toBe(3);
    expect(await count(`${c}.programs`)).toBe(4);
    expect(await count(`${c}.courses`)).toBe(40);
    expect(await count(`${c}.course_prerequisites`)).toBeGreaterThan(15);
    expect(await count(`${c}.academic_years`)).toBe(2);
    expect(await count(`${c}.terms`)).toBe(4);
    expect(await count(`${c}.students`)).toBe(300);
    expect(await count(`${c}.students where not is_seed`)).toBe(0);
    expect(await count(`${c}.final_grades where status = 'locked'`)).toBeGreaterThan(500);
    expect(await count(`${c}.course_registrations where status = 'submitted'`)).toBeGreaterThan(0);
    expect(await count(`${c}.audit_events`)).toBe(0);
    const states = await sql.unsafe<{ status: string; currency: string }[]>(
      `select distinct status, currency from ${c}.invoices`,
    );
    for (const status of ["issued", "partially_paid", "paid"]) {
      for (const currency of ["USD", "LRD"]) {
        expect(states).toContainEqual({ status, currency });
      }
    }
  });

  it("links the demo student and gives every published role a membership", async () => {
    const student = await one<{ first_name: string }>(
      `select first_name from ${c}.students where user_id = $1`,
      [users.student],
    );
    expect(student.first_name).toBe("Ama");
    expect(await count(`${c}.memberships`)).toBe(
      DEMOS.college.accounts.length + DEMOS.college.staff.length,
    );
  });

  it("is the same data on every run", async () => {
    const names = () =>
      sql.unsafe<{ n: string }[]>(
        `select first_name || ' ' || last_name as n from ${c}.students order by student_number`,
      );
    const before = (await names()).map((r) => r.n);
    await resetDemo(sql, admin, "college");
    expect((await names()).map((r) => r.n)).toEqual(before);
  }, 60_000);
});

describe("sample records", () => {
  it("cannot be edited or deleted by a visitor", async () => {
    const seed = await one<{ id: string }>(`select id from ${c}.students limit 1`);
    await expect(
      asUser(sql, users.registrar ?? "", (tx) =>
        tx.unsafe(`update ${c}.students set phone = '+231 770 999 999' where id = $1`, [seed.id]),
      ),
    ).rejects.toThrow(/sample records/);
  });

  it("lets a visitor create and edit their own records, never marked as samples", async () => {
    const id = await asUser(sql, users.registrar ?? "", async (tx) => {
      const [row] = await tx.unsafe<{ id: string; is_seed: boolean }[]>(
        `insert into ${c}.students (student_number, first_name, last_name, is_seed)
         values ('', 'Visitor', 'Record', true) returning id, is_seed`,
      );
      expect(row?.is_seed).toBe(false);
      await tx.unsafe(`update ${c}.students set phone = '+231 770 000 001' where id = $1`, [
        row?.id ?? "",
      ]);
      return row?.id;
    });
    expect(await count(`${c}.students where id = $1 and phone is not null`, [id])).toBe(1);
  });

  it("can be moved along by workflows but not voided", async () => {
    const invoice = await one<{ id: string; currency: string }>(
      `select id, currency from ${c}.invoices where status = 'issued' limit 1`,
    );
    await asUser(sql, users.bursar ?? "", (tx) =>
      tx.unsafe(`select * from ${c}.record_payment(gen_random_uuid(), $1, 100, $2, 'cash')`, [
        invoice.id,
        invoice.currency,
      ]),
    );
    const payment = await one<{ id: string }>(
      `select id from ${c}.payments where status = 'posted' and is_seed limit 1`,
    );
    await expect(
      asUser(sql, users.bursar ?? "", (tx) =>
        tx.unsafe(`select ${c}.void_payment($1, 'Entered twice')`, [payment.id]),
      ),
    ).rejects.toThrow(/sample records/);

    const submitted = await one<{ id: string }>(
      `select id from ${c}.course_registrations where status = 'submitted' limit 1`,
    );
    await asUser(sql, users.registrar ?? "", (tx) =>
      tx.unsafe(`select ${c}.decide_registration($1, true)`, [submitted.id]),
    );
    expect(
      await count(`${c}.course_registrations where id = $1 and status = 'approved'`, [
        submitted.id,
      ]),
    ).toBe(1);
  });

  it("keeps published grades from being reopened", async () => {
    const offering = await one<{ offering_id: string }>(
      `select offering_id from ${c}.final_grades where status = 'locked' limit 1`,
    );
    await expect(
      asUser(sql, users.registrar ?? "", (tx) =>
        tx.unsafe(`select ${c}.reopen_grades($1, 'Marking error')`, [offering.offering_id]),
      ),
    ).rejects.toThrow(/sample records/);
  });
});

describe("demo restrictions", () => {
  it("locks settings and memberships against visitors", async () => {
    await expect(
      asUser(sql, users.admin ?? "", (tx) =>
        tx.unsafe(`update ${c}.settings set org_name = 'Changed'`),
      ),
    ).rejects.toThrow(/cannot change settings/);
    await expect(
      asUser(sql, users.admin ?? "", (tx) =>
        tx.unsafe(`update ${c}.memberships set status = 'suspended' where user_id = $1`, [
          users.student ?? "",
        ]),
      ),
    ).rejects.toThrow(/cannot change users or roles/);
  });

  it("counts logins per key and writes per user", async () => {
    const key = `login:test-${Date.now()}`;
    const results: boolean[] = [];
    for (let i = 0; i < 11; i++) {
      const [row] = await sql.unsafe<{ ok: boolean }[]>(
        `select ${c}.demo_rate_hit($1, 10, 900) as ok`,
        [key],
      );
      results.push(Boolean(row?.ok));
    }
    expect(results.slice(0, 10).every(Boolean)).toBe(true);
    expect(results[10]).toBe(false);

    const writes = await asUser(sql, users.instructor ?? "", async (tx) => {
      const out: boolean[] = [];
      for (let i = 0; i < 61; i++) {
        const [row] = await tx.unsafe<{ ok: boolean }[]>(`select ${c}.demo_write_allowed() as ok`);
        out.push(Boolean(row?.ok));
      }
      return out;
    });
    expect(writes.filter(Boolean)).toHaveLength(60);
    expect(writes.at(-1)).toBe(false);
  });

  it("keeps the published password when a visitor tries to change it", async () => {
    const email = DEMOS.college.accounts.find((a) => a.slug === "student")?.email ?? "";
    const client = createClient(keys.apiUrl, keys.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const signIn = await client.auth.signInWithPassword({ email, password: DEMO_PASSWORD });
    expect(signIn.error).toBeNull();
    await client.auth.updateUser({ password: "Changed@2026" });
    await client.auth.signOut();
    const again = await client.auth.signInWithPassword({ email, password: DEMO_PASSWORD });
    expect(again.error).toBeNull();
  });

  it("wipes visitors' records at the reset", async () => {
    await asUser(sql, users.registrar ?? "", (tx) =>
      tx.unsafe(
        `insert into ${c}.students (student_number, first_name, last_name) values ('', 'Temporary', 'Visitor')`,
      ),
    );
    await resetDemo(sql, admin, "college");
    expect(await count(`${c}.students where not is_seed`)).toBe(0);
    expect(await count(`${c}.students`)).toBe(300);
  }, 60_000);
});

describe("high school demo seed", () => {
  it("has the sizes SPEC.md 11.4 asks for", async () => {
    await resetDemo(sql, admin, "highschool", { exposeLocally: true });
    expect(await count(`${h}.grade_levels`)).toBe(15);
    expect(await count(`${h}.sections`)).toBe(30);
    expect(await count(`${h}.students`)).toBe(1008);
    expect(await count(`${h}.students where not is_seed`)).toBe(0);
    const sizes = await sql.unsafe<{ size: number }[]>(
      `select count(*)::integer as size from ${h}.student_placements group by section_id`,
    );
    expect(new Set(sizes.map((s) => s.size)).size).toBeGreaterThan(10);
    expect(await count(`${h}.memberships where role = 'teacher'`)).toBe(38);
    expect(await count(`${h}.section_subjects where teacher_id is null`)).toBe(0);
    // Every teacher has classes, and every class teacher teaches their own class.
    expect(await count(`(select distinct teacher_id from ${h}.section_subjects) t`)).toBe(38);
    expect(
      await count(
        `${h}.sections s where not exists (select from ${h}.section_subjects ss
         where ss.section_id = s.id and ss.teacher_id = s.homeroom_teacher_id)`,
      ),
    ).toBe(0);
    expect(
      await count(`(select distinct date from ${h}.attendance where date < current_date) d`),
    ).toBe(60);
    expect(await count(`${h}.period_scores where status = 'locked'`)).toBeGreaterThan(30_000);
    // Building the school leaves no trace; only the sample activity of its people is there.
    expect(await count(`${h}.audit_events`)).toBeGreaterThan(100);
    expect(
      await count(
        `${h}.audit_events a where a.created_at > now() or not exists (
           select from ${h}.memberships m where m.user_id = a.actor_id)`,
      ),
    ).toBe(0);
    const parent = DEMOS.highschool.accounts.find((a) => a.slug === "parent")?.email ?? "";
    expect(
      await count(
        `${h}.student_guardians sg join ${h}.guardians g on g.id = sg.guardian_id
         join auth.users u on u.id = g.user_id where u.email = $1`,
        [parent],
      ),
    ).toBe(2);
    // Every payment that is not cash was checked first.
    expect(await count(`${h}.payment_checks where status = 'confirmed'`)).toBe(
      await count(`${h}.payments where method <> 'cash'`),
    );
  }, 120_000);

  it("leaves work for visitors, and most families have paid", async () => {
    expect(await count(`${h}.grade_sheets where status = 'submitted'`)).toBe(24);
    expect(await count(`${h}.grade_sheets where sent_back_reason is not null`)).toBe(1);
    expect(await count(`${h}.payment_checks where status = 'waiting'`)).toBe(40);
    expect(await count(`${h}.payment_checks where status = 'rejected'`)).toBe(5);
    const owing = await count(
      `(select distinct student_id from ${h}.student_balances where balance_minor > 0) d`,
    );
    expect(owing).toBeGreaterThan(100);
    expect(owing).toBeLessThan(1008 / 3);
    // Every class has its full week, and the calendar has something coming up.
    expect(await count(`${h}.timetable_slots`)).toBe(6 * 25 + 24 * 35 - 12);
    expect(await count(`${h}.calendar_events where starts_on >= current_date`)).toBeGreaterThan(5);
  });

  it("is the same on every run, money and marks included", async () => {
    const sums = () =>
      sql.unsafe(
        `select s.student_number, s.last_name,
           (select sum(balance_minor)::text from ${h}.student_balances b where b.student_id = s.id) as owed,
           (select sum(p.score)::text from ${h}.period_scores p where p.student_id = s.id) as marks,
           (select count(*)::text from ${h}.attendance a where a.student_id = s.id and a.status = 'present') as present
         from ${h}.students s order by s.student_number`,
      );
    const before = [...(await sums())];
    await resetDemo(sql, admin, "highschool", { exposeLocally: true });
    expect([...(await sums())]).toEqual(before);
  }, 60_000);

  it("logs changes again after the rebuild", async () => {
    expect(
      await count(
        `pg_trigger t join pg_class r on r.oid = t.tgrelid
         where r.relnamespace = $1::regnamespace and t.tgname = 'audit_row' and t.tgenabled <> 'O'`,
        [h],
      ),
    ).toBe(0);
  });

  it("adds totals up in the database, over more than 1,000 rows, for who may see them", async () => {
    const as = async <T extends object>(slug: string, query: string, params: unknown[] = []) => {
      const { id } = await one<{ id: string }>(`select id from auth.users where email = $1`, [
        DEMOS.highschool.accounts.find((a) => a.slug === slug)?.email,
      ]);
      return asUser(sql, id, (tx) => tx.unsafe<T[]>(query, params as never[]));
    };
    const direct = <T extends object>(query: string) => sql.unsafe<T[]>(query);
    const months = `select to_char(received_at at time zone 'UTC', 'YYYY-MM') as month, currency,
      sum(amount_minor)::bigint as collected_minor from ${h}.payments
      where status = 'posted' and received_at >= '2020-01-01' group by 1, 2 order by 1, 2`;
    const byMonth = `select * from ${h}.fees_by_month('2020-01-01')`;
    expect([...(await as("principal", byMonth))]).toEqual([...(await direct(months))]);
    expect([...(await as("registrar", byMonth))]).toEqual([]);

    const owing = `select ${h}.students_owing() as n`;
    expect((await as<{ n: number }>("bursar", owing))[0]?.n).toBe(
      await count(
        `(select distinct student_id from ${h}.student_balances where balance_minor > 0) d`,
      ),
    );
    expect((await as<{ n: number }>("registrar", owing))[0]?.n).toBe(0);
    expect((await as<{ n: number }>("parent", owing))[0]?.n).toBe(1);

    const days = `select sum(present + late + absent + excused)::integer as n
      from ${h}.attendance_by_day('2020-01-01', current_date)`;
    expect((await as<{ n: number }>("principal", days))[0]?.n).toBe(await count(`${h}.attendance`));
    const [family] = await as<{ n: number }>("parent", days);
    expect(family?.n).toBeGreaterThan(100);
    expect(family?.n).toBeLessThan(130);

    const levels = `select sum(students)::integer as n from ${h}.level_counts`;
    expect((await as<{ n: number }>("registrar", levels))[0]?.n).toBe(1008);
    expect((await as<{ n: number }>("parent", levels))[0]?.n).toBe(2);

    const waiting = `select count(*)::integer as n from ${h}.grade_sheets where status = 'submitted'`;
    expect((await as<{ n: number }>("principal", waiting))[0]?.n).toBe(24);
    // Families see published grades only.
    expect((await as<{ n: number }>("parent", waiting))[0]?.n).toBe(0);
  });

  it("tells each role what waits for them, and which classes have no attendance", async () => {
    const as = async <T extends object>(slug: string, query: string, params: unknown[] = []) => {
      const { id } = await one<{ id: string }>(`select id from auth.users where email = $1`, [
        DEMOS.highschool.accounts.find((a) => a.slug === slug)?.email,
      ]);
      return asUser(sql, id, (tx) => tx.unsafe<T[]>(query, params as never[]));
    };
    const waiting = `select * from ${h}.waiting_work()`;
    expect([...(await as("principal", waiting))]).toEqual([{ grade_sheets: 24, payments: 40 }]);
    expect([...(await as("bursar", waiting))]).toEqual([{ grade_sheets: 0, payments: 40 }]);
    expect([...(await as("registrar", waiting))]).toEqual([{ grade_sheets: 24, payments: 0 }]);

    const missing = `select class from ${h}.classes_without_attendance($1)`;
    // A recorded day, the same day without one class, a weekend and a holiday.
    const { day } = await one<{ day: string }>(
      `select min(date)::text as day from ${h}.attendance`,
    );
    expect(await as("registrar", missing, [day])).toHaveLength(0);
    const undo = new Error("undo");
    await sql
      .begin(async (tx) => {
        await tx.unsafe(`select set_config('corex.demo_seeding', 'on', true)`);
        await tx.unsafe(
          `delete from ${h}.attendance where date = $1 and class_ref_id = (
             select s.id from ${h}.sections s join ${h}.grade_levels g on g.id = s.grade_level_id
             where g.name = 'K-I' and s.name = 'B')`,
          [day],
        );
        const left = (query: string, on: string) => tx.unsafe<{ class: string }[]>(query, [on]);
        expect([...(await left(missing, day))]).toEqual([{ class: "K-I B" }]);
        expect(
          await left(
            `${missing.replace("$1", "$1::date - extract(isodow from $1::date)::integer")}`,
            day,
          ),
        ).toHaveLength(0);
        await tx.unsafe(
          `insert into ${h}.calendar_events (title, kind, starts_on, ends_on) values ('Closed', 'holiday', $1, $1)`,
          [day],
        );
        expect(await left(missing, day)).toHaveLength(0);
        throw undo;
      })
      .catch((error: unknown) => {
        if (error !== undo) throw error;
      });
  });

  it("lists students, guardians and staff, with only what each role may see", async () => {
    const as = async <T extends object>(slug: string, query: string, params: unknown[] = []) => {
      const { id } = await one<{ id: string }>(`select id from auth.users where email = $1`, [
        DEMOS.highschool.accounts.find((a) => a.slug === slug)?.email,
      ]);
      return [...(await asUser(sql, id, (tx) => tx.unsafe<T[]>(query, params as never[])))];
    };
    type Row = {
      class: string;
      guardian: { name: string } | null;
      attendance_rate: number | null;
      balances: Record<string, number> | null;
      owes: boolean;
    };
    const kebeh = `select class, guardian, attendance_rate, balances, owes from ${h}.student_directory
      where search_text like '%kebeh%' and search_text like '%doe%' and class = 'Grade 11 A'`;
    const [principal] = await as<Row>("principal", kebeh);
    expect(principal?.guardian?.name).toBe("Comfort Doe");
    expect(principal?.attendance_rate).toBeGreaterThan(50);
    const due = await sql.unsafe<{ currency: string; n: string }[]>(
      `select b.currency, b.balance_minor::text as n from ${h}.student_balances b
       join ${h}.student_directory d on d.id = b.student_id
       where d.search_text like '%kebeh%doe%' and d.class = 'Grade 11 A' and b.balance_minor > 0`,
    );
    expect(principal?.owes).toBe(due.length > 0);
    expect(principal?.balances ?? {}).toEqual(
      Object.fromEntries(due.map((d) => [d.currency, Number(d.n)])),
    );
    // The Registrar sees no money, the Finance Admin no attendance.
    expect((await as<Row>("registrar", kebeh))[0]).toMatchObject({ balances: null, owes: false });
    expect((await as<Row>("bursar", kebeh))[0]).toMatchObject({ attendance_rate: null });

    const n = (table: string) => `select count(*)::integer as n from ${h}.${table}`;
    expect(await as("registrar", n("student_directory"))).toEqual([{ n: 1008 }]);
    expect(await as("bursar", `${n("student_directory")} where owes`)).toEqual([
      {
        n: await count(
          `(select distinct student_id from ${h}.student_balances where balance_minor > 0) d`,
        ),
      },
    ]);
    expect(await as("parent", n("student_directory"))).toEqual([{ n: 2 }]);

    // A phone is found however it is written; brothers and sisters are together.
    const comfort = await as<{ child_count: number; children: { name: string }[] }>(
      "registrar",
      `select child_count, children from ${h}.guardian_directory where search_text like '%770111222%'`,
    );
    expect(comfort).toHaveLength(1);
    expect(comfort[0]?.child_count).toBe(2);
    expect(comfort[0]?.children).toHaveLength(2);
    expect(await as("registrar", n("guardian_directory"))).toEqual([
      { n: await count(`${h}.guardians`) },
    ]);
    expect(await as("parent", n("guardian_directory"))).toEqual([{ n: 1 }]);
    expect(await as("teacher", n("guardian_directory"))).toEqual([{ n: 0 }]);

    const staff = `select display_name, roles from ${h}.staff_directory()`;
    expect(await as("registrar", staff)).toHaveLength(
      await count(
        `(select distinct user_id from ${h}.memberships where role not in ('student', 'parent')) m`,
      ),
    );
    for (const slug of ["bursar", "teacher", "parent"]) expect(await as(slug, staff)).toEqual([]);
  });

  it("lets visitors finish the work left for them, but not change published records", async () => {
    const as = async (slug: string) =>
      (
        await one<{ id: string }>(`select id from auth.users where email = $1`, [
          DEMOS.highschool.accounts.find((a) => a.slug === slug)?.email,
        ])
      ).id;
    const [teacher, principal, registrar, finance] = await Promise.all(
      ["teacher", "principal", "registrar", "bursar"].map(as),
    );
    const locked = await one<{ section_subject_id: string; marking_period_id: string }>(
      `select section_subject_id, marking_period_id from ${h}.period_scores
       where status = 'locked' limit 1`,
    );
    const sheet = await one<{ section_subject_id: string; marking_period_id: string }>(
      `select section_subject_id, marking_period_id from ${h}.grade_sheets
       where sent_back_reason is not null`,
    );
    const params = [sheet.section_subject_id, sheet.marking_period_id];
    const where = "where section_subject_id = $1 and marking_period_id = $2";
    await expect(
      asUser(sql, principal ?? "", (tx) =>
        tx.unsafe(`select ${h}.reopen_period_scores($1, $2, 'Check')`, [
          locked.section_subject_id,
          locked.marking_period_id,
        ]),
      ),
    ).rejects.toThrow(/sample records/);

    // The seeding switch marks one half-finished admission as a sample record.
    await sql.begin(async (tx) => {
      await tx.unsafe(`select set_config('corex.demo_seeding', 'on', true)`);
      await tx.unsafe(`insert into ${h}.admission_drafts (data) values ('{"first_name": "Yah"}')`);
    });
    await asUser(sql, teacher ?? "", async (tx) => {
      await tx.unsafe(`update ${h}.period_scores set score = 75 ${where}`, params);
      await tx.unsafe(`select ${h}.submit_period_scores($1, $2)`, params);
    });
    await asUser(sql, principal ?? "", (tx) =>
      tx.unsafe(`select ${h}.approve_period_scores($1, $2)`, params),
    );
    await asUser(sql, registrar ?? "", (tx) => tx.unsafe(`delete from ${h}.admission_drafts`));
    expect(await count(`${h}.admission_drafts`)).toBe(0);
    const waiting = await one<{ id: string }>(
      `select id from ${h}.payment_checks where status = 'waiting' limit 1`,
    );
    await expect(
      asUser(sql, finance ?? "", (tx) => tx.unsafe(`delete from ${h}.payment_checks`)),
    ).rejects.toThrow(/permission denied/);
    await asUser(sql, finance ?? "", (tx) =>
      tx.unsafe(`select ${h}.confirm_payment_check($1)`, [waiting.id]),
    );
    expect(await count(`${h}.receipts where payment_id = $1`, [waiting.id])).toBe(1);
  }, 60_000);
});

describe("finance demo seed", () => {
  const f = DEMOS.finance.schema;

  it("has the sizes SPEC.md 11.4 asks for", async () => {
    await resetDemo(sql, admin, "finance", { exposeLocally: true });
    expect(await count(`${f}.accounts`)).toBe(3);
    expect(await count(`(select distinct currency from ${f}.accounts) c`)).toBe(2);
    expect(await count(`${f}.counterparties`)).toBe(30);
    expect(await count(`${f}.sales_invoices`)).toBe(63);
    expect(await count(`${f}.quotes`)).toBe(5);
    expect(await count(`${f}.credit_notes`)).toBe(1);
    expect(await count(`${f}.customer_credits where amount_minor > used_minor`)).toBe(2);
    expect(await count(`${f}.pay_details where state = 'confirmed'`)).toBe(2);
    expect(await count(`${f}.pay_details where state = 'waiting'`)).toBe(1);
    expect(await count(`${f}.employees`)).toBe(13);
    expect(await count(`${f}.payroll_runs where status = 'paid'`)).toBe(12);
    expect(
      await count(`(select distinct date_trunc('month', entry_date) from ${f}.money_entries) m`),
    ).toBe(18);
    expect(await count(`${f}.money_entries where not is_seed`)).toBe(0);
    const negative = await count(`${f}.account_balances where balance_minor < 0`);
    expect(negative).toBe(0);
    // Both sides are equal on every day, and customers owe what the open invoices say.
    expect(
      await count(
        `(select entry_date from ${f}.journal_lines group by entry_date
          having sum(base_debit_minor) <> sum(base_credit_minor)) x`,
      ),
    ).toBe(0);
    const [owed] = await sql.unsafe<{ same: boolean }[]>(
      `select (select sum(total_minor - paid_minor - credited_minor) from ${f}.sales_invoices where status not in ('void', 'draft'))
        = (select sum(debit_minor - credit_minor) from ${f}.journal_lines l
           join ${f}.chart_accounts c on c.id = l.account_id where c.key = 'customers') as same`,
    );
    expect(owed?.same).toBe(true);
    // The same for suppliers; one bill is due tomorrow, two are late.
    const [owe] = await sql.unsafe<{ same: boolean }[]>(
      `select (select sum(open_base) from ${f}.open_bills)
        = (select sum(credit_minor - debit_minor) from ${f}.journal_lines l
           join ${f}.chart_accounts c on c.id = l.account_id where c.key = 'suppliers') as same`,
    );
    expect(owe?.same).toBe(true);
    expect(await count(`${f}.bills`)).toBe(29);
    // One large expense waits for the Owner, one tax is still to hand over, half the insurance has counted.
    expect(await count(`${f}.expense_requests where state = 'waiting'`)).toBe(1);
    expect(await count(`${f}.kept_tax_months where open_minor > 0`)).toBeGreaterThan(0);
    expect(await count(`${f}.kept_tax_months where due_on < ${f}.business_today()`)).toBe(0);
    expect(await count(`${f}.cost_spread_steps where state = 'booked'`)).toBe(6);
    expect(await count(`${f}.budget_amounts`)).toBeGreaterThan(100);
    expect(await count(`${f}.open_bills where due_date = ${f}.business_today() + 1`)).toBe(1);
    expect(await count(`${f}.open_bills where due_date < ${f}.business_today()`)).toBe(2);
    expect(await count(`${f}.repeating`)).toBe(3);
    expect(await count(`${f}.repeating where problem is not null`)).toBe(0);
    expect(await count(`${f}.due_reminders()`)).toBeGreaterThan(0);
    expect(await count(`${f}.messages where state in ('waiting', 'sending')`)).toBe(0);
    // Five counted items, two of them low, and one order that is late. The list is the ledger.
    expect(await count(`${f}.stock_now`)).toBe(5);
    expect(await count(`${f}.stock_check() where list <> ledger or list <= 0`)).toBe(0);
    // Two things in use, one sold, one that nobody put on the list; a loan that is due this week.
    expect(await count(`${f}.things where state = 'running'`)).toBe(2);
    expect(await count(`${f}.things where state = 'sold'`)).toBe(1);
    expect(await count(`${f}.loans where state = 'running'`)).toBe(2);
    // A grant and a gift for one purpose, both with money left; a rent that is divided; both sides
    // are equal for each grant too.
    expect(await count(`${f}.grants where state = 'open'`)).toBe(2);
    expect(
      await count(`${f}.grant_figures(array(select id from ${f}.grants)) where here_base > 0`),
    ).toBe(2);
    expect(
      await count(`${f}.grant_figures(array(select id from ${f}.grants)) where other_base <> 0`),
    ).toBe(0);
    expect(await count(`${f}.projects where kind = 'shared'`)).toBe(1);
    expect(
      await count(
        `(select 1 from ${f}.journal_lines group by entry_id, grant_id
          having sum(base_debit_minor) <> sum(base_credit_minor)) x`,
      ),
    ).toBe(0);
    // A connected shop: yesterday waits for an account, everything before is booked.
    expect(await count(`${f}.day_totals where status = 'booked'`)).toBeGreaterThan(15);
    expect(await count(`${f}.day_totals where status = 'waiting' and waits_for = 'accounts'`)).toBe(
      1,
    );
  }, 120_000);

  // The demo is rebuilt every night: first days, last days, weekends and a leap day.
  it("can be built on any day", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      for (const date of ["2027-01-01", "2027-02-28", "2027-03-31", "2028-02-29", "2028-05-07"]) {
        vi.setSystemTime(`${date}T12:00:00Z`);
        // The database thinks it is that day too.
        const then = postgres(process.env.DATABASE_URL ?? LOCAL_DATABASE_URL, {
          max: 1,
          connection: { "corex.clock": `${date} 12:00:00+00` } as never,
        });
        try {
          await resetDemo(then, admin, "finance");
          const [n] = await then.unsafe(
            `select (select count(*)::int from ${f}.open_bills where due_date = ${f}.business_today() + 1) as due,
              (select count(*)::int from ${f}.open_bills where due_date < ${f}.business_today()) as late,
              (select count(*)::int from ${f}.repeating where problem is not null) as stuck,
              (select count(*)::int from ${f}.expense_requests where state = 'waiting') as asked,
              (select count(*)::int from ${f}.kept_tax_months where due_on < ${f}.business_today()) as kept,
              (select count(*)::int from ${f}.tax_changes) as returns_changed,
              (select count(*)::int from ${f}.account_balances where balance_minor < 0) as negative,
              (select count(*)::int from ${f}.stock_now where quantity < 0) as below,
              (select count(*)::int from ${f}.stock_check() where list <> ledger) as differs,
              (select count(*)::int from ${f}.loan_steps where state = 'waiting'
                and due_on < ${f}.business_today()) as unpaid,
              (select count(*)::int from ${f}.loan_steps where state = 'waiting'
                and due_on <= ${f}.business_today() + 7) as this_week,
              -- The list is the books, without the freezer that is not on it yet.
              (select sum(l.debit_minor - l.credit_minor)::int from ${f}.journal_lines l
                join ${f}.chart_accounts c on c.id = l.account_id where c.section = 'keep')
                - (select sum(worth_minor)::int from ${f}.thing_list) as not_listed`,
          );
          expect(n, date).toEqual({
            due: 1,
            late: 2,
            stuck: 0,
            asked: 1,
            kept: 0,
            returns_changed: 0,
            negative: 0,
            below: 0,
            differs: 0,
            unpaid: 0,
            this_week: 1,
            not_listed: 64_000,
          });
        } finally {
          await then.end();
        }
      }
    } finally {
      vi.useRealTimers();
      await resetDemo(sql, admin, "finance", { exposeLocally: true });
    }
  }, 120_000);

  it("keeps sample entries from being voided by visitors", async () => {
    const accountant = (
      await one<{ id: string }>(`select id from auth.users where email = $1`, [
        DEMOS.finance.accounts.find((a) => a.slug === "accountant")?.email,
      ])
    ).id;
    const entry = await one<{ id: string }>(
      `select id from ${f}.money_entries where status = 'posted' and for_kind = 'direct' limit 1`,
    );
    await expect(
      asUser(sql, accountant, (tx) =>
        tx.unsafe(`select ${f}.cancel_money($1, 'Mistake')`, [entry.id]),
      ),
    ).rejects.toThrow(/sample records/);
  });
});

describe("clinic demo seed", () => {
  const k = DEMOS.clinic.schema;
  const as = async (slug: string) =>
    (
      await one<{ id: string }>(`select id from auth.users where email = $1`, [
        DEMOS.clinic.accounts.find((a) => a.slug === slug)?.email,
      ])
    ).id;

  it("has the data SPEC.md 11.4 asks for", async () => {
    await resetDemo(sql, admin, "clinic", { exposeLocally: true });
    // 400 patients plus one registered twice, flagged as a possible duplicate (CLN-08).
    expect(await count(`${k}.patients`)).toBe(401);
    expect(await count(`${k}.patients where possible_duplicate_of is not null`)).toBeGreaterThan(0);
    expect(
      await count(`(select distinct date_trunc('month', opened_at) from ${k}.encounters) m`),
    ).toBeGreaterThanOrEqual(18);
    expect(await count(`${k}.encounters`)).toBeGreaterThan(3000);
    expect(await count(`${k}.vitals`)).toBeGreaterThan(3000);
    expect(await count(`${k}.clinical_notes where signed_at is not null`)).toBeGreaterThan(3000);
    expect(await count(`${k}.clinical_notes where supersedes_id is not null`)).toBeGreaterThan(0);
    expect(
      await count(
        `${k}.appointments where status = 'booked' and starts_at > now() + interval '7 days'`,
      ),
    ).toBeGreaterThan(0);
    expect(await count(`${k}.queue_entries where status <> 'done'`)).toBeGreaterThan(3);
    // To pay: a consultation and a test, and both for the emergency, who is seen first.
    expect(
      await count(
        `${k}.charges where invoice_id is null and plan_id is null and cancelled_at is null
           and source not in ('night', 'medicine')`,
      ),
    ).toBe(4);
    // The wards: fifteen of 24 beds in use, two being cleaned, two patients waiting for a bed.
    expect(await count(`${k}.beds`)).toBe(24);
    expect(await count(`${k}.beds where cleaning_since is not null`)).toBe(2);
    for (const [status, n] of [
      ["in", 15],
      ["waiting", 2],
      ["left", 8],
    ] as const)
      expect(await count(`${k}.admissions where status = '${status}'`), status).toBe(n);
    expect(await count(`${k}.admissions where leaving is not null and status = 'in'`)).toBe(2);
    // Each night once, and the last one before today (CLN-24).
    expect(
      await count(
        `${k}.admissions a where a.admitted_at is not null
         and (select count(*) from ${k}.charges c where c.admission_id = a.id)
             <> coalesce(a.left_at::date, current_date) - a.admitted_at::date`,
      ),
    ).toBe(0);
    expect(await count(`${k}.deposits where admission_id is not null`)).toBe(3);
    // Every hour that has passed is ticked, and only C2 waits for its times (CLN-22).
    expect(
      await count(
        `${k}.chart_hours(array(select id from ${k}.admissions where status = 'in')) h
         where h.due_at <= now() - interval '10 minutes' and not exists
           (select 1 from ${k}.medicine_doses d where d.item_id = h.item_id and d.due_at = h.due_at)`,
      ),
    ).toBe(0);
    expect(await count(`${k}.medicine_doses where ticked_at > now()`)).toBe(0);
    expect(
      await count(
        `${k}.vitals v join ${k}.admissions a on a.encounter_id = v.encounter_id where v.recorded_at > now()`,
      ),
    ).toBe(0);
    expect(await count(`${k}.stay_summaries where signed_at is null`)).toBe(1);
    expect(await count(`${k}.stay_summaries where signed_at is not null`)).toBe(9);
    // Medicines as a list in the last months, before that a text in the note; nobody gets
    // what they are allergic to (CLN-28).
    expect(await count(`${k}.prescription_items`)).toBeGreaterThan(300);
    expect(
      await count(
        `${k}.prescription_items x join ${k}.patients p on p.id = x.patient_id
         where p.has_allergies and (x.allergies_seen is null
           or (p.allergy_notes = 'Penicillin' and x.medicine ilike '%amoxicillin%'))`,
      ),
    ).toBe(0);
    // Treatment plans in every state, one with a late payment and two to come (CLN-19).
    for (const [status, n] of [
      ["offered", 1],
      ["thinking", 1],
      ["accepted", 3],
      ["declined", 1],
      ["finished", 1],
    ] as const)
      expect(await count(`${k}.treatment_plans where status = '${status}'`), status).toBe(n);
    expect(await count(`${k}.charges where source = 'plan_part' and invoice_id is null`)).toBe(3);
    expect(await count(`${k}.charges where invoice_id is null and due_on < current_date`)).toBe(1);
    expect(await count(`${k}.plan_sessions where appointment_id is not null`)).toBe(1);
    // The money page has something on every tab (CLN-30, CLN-32), and products wait.
    for (const [status, n] of [
      ["waiting", 2],
      ["approved", 3],
      ["refused", 1],
    ] as const)
      expect(await count(`${k}.refunds where status = '${status}'`), status).toBe(n);
    expect(await count(`${k}.bill_reductions where kind = 'discount'`)).toBe(2);
    expect(await count(`${k}.charges where source = 'product' and done_at is null`)).toBe(3);
    // Nothing is paid beyond the bill.
    expect(await count(`${k}.invoice_balances where paid_minor > total_minor`)).toBe(0);
    expect(
      await count(`${k}.charges where source = 'consultation' and invoice_id is not null`),
    ).toBe(5);
    expect(await count(`${k}.doctor_requests where answer = 'waiting'`)).toBe(1);
    // The lab: five tests to do, one of them urgent, new results for the doctor, a correction.
    expect(await count(`${k}.lab_requests where sent_at is null`)).toBe(5);
    expect(await count(`${k}.lab_requests where urgent`)).toBe(1);
    expect(await count(`${k}.lab_results`)).toBeGreaterThan(100);
    expect(await count(`${k}.lab_results where read_at is null`)).toBeGreaterThan(0);
    expect(await count(`${k}.lab_results where version = 2`)).toBe(1);
    expect(
      await count(
        `${k}.lab_requests r join ${k}.charges c on c.id = r.charge_id where (r.sent_at is null) <> (c.done_at is null)`,
      ),
    ).toBe(0);
    // The pharmacy: every batch is the sum of its changes, and nothing lies in the future.
    expect(await count(`${k}.medicines`)).toBe(33);
    expect(
      await count(
        `${k}.medicine_batches b where b.units_left <> (select coalesce(sum(m.quantity), 0) from ${k}.stock_moves m where m.batch_id = b.id)`,
      ),
    ).toBe(0);
    expect(await count(`${k}.stock_moves where left_after < 0 or moved_at > now()`)).toBe(0);
    expect(await count(`${k}.dispensings where kind = 'counter'`)).toBeGreaterThan(100);
    expect(
      await count(
        `${k}.dispensings d join ${k}.charges c on c.id = d.charge_id where d.given_at is null and c.invoice_id is not null`,
      ),
    ).toBeGreaterThan(0);
    expect(await count(`${k}.services`)).toBeGreaterThan(8);
    const states = await sql.unsafe<{ status: string }[]>(
      `select distinct status from ${k}.invoices`,
    );
    for (const status of ["issued", "partially_paid", "paid", "void"]) {
      expect(states).toContainEqual({ status });
    }
    // Every payment has its receipt (CLN-07).
    expect(
      await count(
        `${k}.payments p left join ${k}.receipts r on r.payment_id = p.id where r.id is null`,
      ),
    ).toBe(0);
    // Made from the sample records, and nothing of it in the future.
    expect(await count(`${k}.audit_events`)).toBeGreaterThan(100);
    expect(await count(`${k}.audit_events where created_at > now()`)).toBe(0);
    expect(await count(`${k}.memberships`)).toBe(signInAccounts(DEMOS.clinic).length);
  }, 120_000);

  it("lets visitors count and add medicines, but not rename or reprice the sample ones", async () => {
    const pharmacist = await as("pharmacist");
    const owner = await as("admin");
    const medicine = await one<{ id: string; batch: string; units: number }>(
      `select m.id, b.id as batch, b.units_left as units from ${k}.medicines m
       join ${k}.medicine_batches b on b.medicine_id = m.id where m.name = 'Zinc 20 mg'`,
    );
    const act = (user: string, query: string, values: string[]) =>
      asUser(sql, user, (tx) => tx.unsafe(query, values));
    const line = [{ batch_id: medicine.batch, was: medicine.units, counted: medicine.units - 1 }];
    await act(
      pharmacist,
      `select ${k}.count_stock($1::text::uuid, $2::text::jsonb, 'One is broken')`,
      [medicine.id, JSON.stringify(line)],
    );
    await expect(
      act(owner, `select ${k}.set_medicine_price($1::text::uuid, 1, 'USD')`, [medicine.id]),
    ).rejects.toThrow(/cannot change sample records/);
    await expect(
      act(pharmacist, `select ${k}.set_medicine('Other name', 'Tablet', 5, true, $1::text::uuid)`, [
        medicine.id,
      ]),
    ).rejects.toThrow(/cannot change sample records/);
    await act(owner, `select ${k}.set_medicine('My own medicine', 'Tablet', 5, true)`, []);
    const own = await one<{ id: string }>(
      `select id from ${k}.medicines where name = 'My own medicine'`,
    );
    await act(owner, `select ${k}.set_medicine_price($1::text::uuid, 1, 'USD')`, [own.id]);
  });

  it("lets visitors register patients and take payments, but not change sample records", async () => {
    const reception = await as("reception");
    const cashier = await as("cashier");
    // Registering bumps the seeded patient number counter.
    await asUser(sql, reception, (tx) =>
      tx.unsafe(
        `insert into ${k}.patients (id, patient_number, first_name, last_name) values (gen_random_uuid(), '', 'Visitor', 'Patient')`,
      ),
    );
    const sample = await one<{ id: string }>(`select id from ${k}.patients where is_seed limit 1`);
    await expect(
      asUser(sql, reception, (tx) =>
        tx.unsafe(`update ${k}.patients set phone = '0770000000' where id = $1`, [sample.id]),
      ),
    ).rejects.toThrow(/sample records/);
    const unpaid = await one<{ id: string; currency: string }>(
      `select id, currency from ${k}.invoices where status = 'issued' and payer_type = 'self' limit 1`,
    );
    await asUser(sql, cashier, (tx) =>
      tx.unsafe(`select * from ${k}.record_payment(gen_random_uuid(), $1, 100, $2, 'cash')`, [
        unpaid.id,
        unpaid.currency,
      ]),
    );
    const posted = await one<{ id: string }>(
      `select id from ${k}.payments where is_seed and status = 'posted' limit 1`,
    );
    await expect(
      asUser(sql, cashier, (tx) =>
        tx.unsafe(`select ${k}.void_payment($1, 'Mistake')`, [posted.id]),
      ),
    ).rejects.toThrow(/the Admin decides/);
    // The question can be asked, but a sample payment stays.
    const [asked] = await asUser(sql, cashier, (tx) =>
      tx.unsafe<{ id: string }[]>(`select ${k}.ask_payment_cancel($1, 'Mistake') as id`, [
        posted.id,
      ]),
    );
    const admin1 = await as("admin");
    await expect(
      asUser(sql, admin1, (tx) =>
        tx.unsafe(`select ${k}.decide_refund($1, true)`, [asked?.id ?? ""]),
      ),
    ).rejects.toThrow(/sample records/);
  });

  it("has every feature but SMS, and no visitor can switch one off", async () => {
    expect(await count(`${k}.features where bought`)).toBe(10);
    expect(await count(`${k}.features where not bought and id = 'sms_messages'`)).toBe(1);
    await expect(
      asUser(sql, await as("admin"), (tx) =>
        tx.unsafe(`select ${k}.set_feature('consultation_fee_first', false)`),
      ),
    ).rejects.toThrow(/cannot change features in the demo/);
  });

  it("has online bookings in every state, and keeps no number or birth date a visitor types", async () => {
    for (const [status, n] of [
      ["waiting", 2],
      ["confirmed", 3],
      ["not_found", 1],
    ] as const)
      expect(
        await count(`${k}.deposits where booking_id is not null and status = '${status}'`),
        status,
      ).toBe(n);
    // One known patient waits for reception, one is on the record already.
    expect(await count(`${k}.bookings where patient_id is null`)).toBe(5);

    const book = async (phone: string) => {
      const { at } = await one<{ at: string }>(
        `select t ->> 'at' as at from jsonb_array_elements(${k}.online_times(null,
           (${k}.online_times(null, null) -> 'days' ->> 3)::date) -> 'times') t
         where (t ->> 'free')::boolean order by 1 desc limit 1`,
      );
      const { number } = await one<{ number: string }>(
        `select ${k}.online_book($1, (select id from ${k}.services where code = 'CONS'), null,
           $2, 'A Visitor', $3, '1990-01-01', 'REF 1') as number`,
        [randomUUID().replaceAll("-", "").repeat(2), at, phone],
      );
      return one<{ phone: string; date_of_birth: string | null }>(
        `select phone, date_of_birth from ${k}.bookings where number = $1`,
        [number],
      );
    };
    const typed = await book("+231770555121");
    expect(typed.phone).toMatch(/^\+23100\d{8}$/);
    expect(typed.date_of_birth).toBeNull();
    // A sample patient's number stays, so reception finds the sample record.
    const { phone } = await one<{ phone: string }>(
      `select phone from ${k}.patients where phone is not null order by id limit 1`,
    );
    expect((await book(phone.replaceAll(" ", ""))).phone).toBe(phone.replaceAll(" ", ""));
  });

  it("lets a visitor tick a dose and sign the summary, and shows the nurse a calm board", async () => {
    const nurse = await as("nurse");
    const doctor = await as("doctor");
    const due = await asUser(sql, nurse, (tx) =>
      tx.unsafe<{ doses_due: number; no_times: number; late: boolean }[]>(
        `select doses_due, no_times, vitals_due_at <= now() as late from ${k}.ward_due()`,
      ),
    );
    expect(due).toHaveLength(15);
    expect(due.filter((d) => d.late || d.no_times > 0)).toHaveLength(1);
    await asUser(sql, nurse, (tx) =>
      tx.unsafe(
        `select ${k}.tick_dose(gen_random_uuid(), a.id, x.id, true, null, 'Pain')
         from ${k}.prescription_items x join ${k}.admissions a on a.encounter_id = x.encounter_id
         where a.status = 'in' and x.medicine like 'Ibuprofen%' and not x.for_home`,
      ),
    );
    await asUser(sql, doctor, (tx) =>
      tx.unsafe(
        `select ${k}.save_summary(admission_id, what_it_was, what_was_done, at_home, true, come_back_on)
         from ${k}.stay_summaries where signed_at is null`,
      ),
    );
    expect(await count(`${k}.stay_summaries where signed_at is null`)).toBe(0);
  });

  it("lets a visitor give a bed and mark one clean, but not change the wards", async () => {
    const reception = await as("reception");
    const adminId = await as("admin");
    await asUser(sql, reception, (tx) =>
      tx.unsafe(
        `select ${k}.give_bed((select id from ${k}.admissions where status = 'waiting' order by asked_at limit 1),
           (select id from ${k}.beds where name = 'M6'))`,
      ),
    );
    await asUser(sql, reception, (tx) =>
      tx.unsafe(`select ${k}.set_bed_clean((select id from ${k}.beds where name = 'W6'), true)`),
    );
    for (const change of [
      `select ${k}.set_ward(null, 'Mine')`,
      `select ${k}.set_ward((select id from ${k}.wards order by name limit 1), 'Mine')`,
      `select ${k}.add_beds((select id from ${k}.wards order by name limit 1), 'X', 1)`,
      `select ${k}.set_bed((select id from ${k}.beds where name = 'W3'), 'Mine', true)`,
    ])
      await expect(
        asUser(sql, adminId, (tx) => tx.unsafe(change)),
        change,
      ).rejects.toThrow(/cannot change the wards in the demo/);
    await expect(
      asUser(sql, adminId, (tx) => tx.unsafe(`select ${k}.set_day_stay(false)`)),
    ).rejects.toThrow(/in the demo|sample/);
  });

  it("does not let a visitor change what the booking page offers", async () => {
    const adminId = await as("admin");
    for (const change of [
      `select ${k}.set_booking_times('[{"day":1,"opens":"08:00","closes":"09:00"}]', 20, 14, 2, '')`,
      `select ${k}.set_booking_deposit(100, 'USD', '0770 111 111')`,
      `select ${k}.add_day_off(current_date + 3, null, 'Closed')`,
      `update ${k}.services set online = false where code = 'CONS'`,
      `insert into ${k}.services (name, code, price_minor, currency, online) values ('X', 'XX', 1, 'USD', true)`,
    ])
      await expect(
        asUser(sql, adminId, (tx) => tx.unsafe(change)),
        change,
      ).rejects.toThrow(/in the demo/);
  });
});
