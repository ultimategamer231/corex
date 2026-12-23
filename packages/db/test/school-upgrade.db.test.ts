// School upgrade (docs/school-upgrade-plan.md): what each role can and cannot do once a
// High School switches on the Principal's approval, the Finance Admin's money rules and
// payments that wait for a check. SCH-02, SCH-03, SCH-06, CORE-06 and CORE-08.
import { randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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
// Each connection runs one transaction at a time, so overlapping ones need their own.
const others = [testDb(), testDb(), testDb()];
const keys = localKeys();
const s = uniqueSchema("up");

const ROLES = {
  admin: "super_admin",
  principal: "principal",
  registrar: "registrar",
  teacher: "teacher",
  otherTeacher: "teacher",
  finance: "bursar",
  parent: "parent",
  otherParent: "parent",
  student: "student",
} as const;
type User = keyof typeof ROLES;
const ALL = Object.keys(ROLES) as User[];
const users = {} as Record<User, string>;
const ids = {} as Record<
  "year" | "term" | "section" | "sectionB" | "math" | "mathB" | "english" | "p1" | "p2",
  string
> &
  Record<"kebeh" | "sando" | "garmai" | "invoice" | "otherInvoice" | "lesson1" | "break", string>;

const NO_BILLING = /role cannot|Only the|permission denied/;
const NOT_ALLOWED = /^Only the|permission denied|row-level security/;

function as<T = Record<string, unknown>>(
  user: User,
  query: string,
  params: unknown[] = [],
  connection = sql,
) {
  return asUser(connection, users[user], (tx: TransactionSql) =>
    tx.unsafe<T[]>(query, params as never[]),
  );
}

async function id(query: string, params: unknown[] = []): Promise<string> {
  const [row] = await sql.unsafe<{ id: string }[]>(query, params as never[]);
  if (!row) throw new Error(`no row: ${query}`);
  return row.id;
}

async function count(user: User, from: string, params: unknown[] = []): Promise<number> {
  const [row] = await as<{ n: number }>(user, `select count(*)::int as n from ${from}`, params);
  return row?.n ?? 0;
}

/** Runs the query as every user not in `allowed`: refused, or nothing changed. */
async function refusedForOthers(allowed: User[], query: string, params: unknown[] = []) {
  for (const user of ALL.filter((u) => !allowed.includes(u))) {
    await expect(as(user, query, params), user).rejects.toThrow(NOT_ALLOWED);
  }
}

beforeAll(async () => {
  await migrateSchema(sql, s, "school");
  await sql.unsafe(
    `insert into ${s}.settings (org_name, config) values ('Test High School',
     '{"principal_approves_grades": true, "finance_admin_only": true, "payments_wait": true}')`,
  );
  await Promise.all(
    ALL.map(async (user) => {
      users[user] = await createTestUser(keys, testEmail(user.toLowerCase()), "Test@2026pass");
      await sql.unsafe(
        `insert into ${s}.memberships (user_id, role, display_name) values ($1, $2, $3)`,
        [users[user], ROLES[user], user],
      );
    }),
  );
  ids.year = await id(
    `insert into ${s}.academic_years (name, starts_on, ends_on, is_current) values ('2026/2027', current_date - 30, current_date + 300, true) returning id`,
  );
  ids.term = await id(
    `insert into ${s}.terms (academic_year_id, name, starts_on, ends_on, is_current) values ($1, 'Semester 1', current_date - 30, current_date + 120, true) returning id`,
    [ids.year],
  );
  const grade = await id(
    `insert into ${s}.grade_levels (name, sort_order) values ('Grade 11', 14) returning id`,
  );
  const section = (name: string, teacher: string) =>
    id(
      `insert into ${s}.sections (grade_level_id, academic_year_id, name, homeroom_teacher_id) values ($1, $2, $3, $4) returning id`,
      [grade, ids.year, name, teacher],
    );
  ids.section = await section("A", users.teacher);
  ids.sectionB = await section("B", users.otherTeacher);
  const math = await id(
    `insert into ${s}.subjects (name, code) values ('Mathematics', 'MATH') returning id`,
  );
  const english = await id(
    `insert into ${s}.subjects (name, code) values ('English', 'ENG') returning id`,
  );
  const teaches = (sectionId: string, subject: string, teacher: string) =>
    id(
      `insert into ${s}.section_subjects (section_id, subject_id, teacher_id) values ($1, $2, $3) returning id`,
      [sectionId, subject, teacher],
    );
  ids.math = await teaches(ids.section, math, users.teacher);
  ids.mathB = await teaches(ids.sectionB, math, users.teacher);
  ids.english = await teaches(ids.section, english, users.otherTeacher);
  const period = (n: number) =>
    id(
      `insert into ${s}.marking_periods (term_id, number, name) values ($1, $2, $3) returning id`,
      [ids.term, n, `Period ${String(n)}`],
    );
  ids.p1 = await period(1);
  ids.p2 = await period(2);
  const student = async (first: string, sectionId: string, userId: string | null = null) => {
    const studentId = await id(
      `insert into ${s}.students (first_name, last_name, user_id) values ($1, 'Doe', $2) returning id`,
      [first, userId],
    );
    await sql.unsafe(
      `insert into ${s}.student_placements (student_id, section_id, academic_year_id) values ($1, $2, $3)`,
      [studentId, sectionId, ids.year],
    );
    return studentId;
  };
  ids.kebeh = await student("Kebeh", ids.section, users.student);
  ids.sando = await student("Sando", ids.section);
  ids.garmai = await student("Garmai", ids.sectionB);
  for (const [parent, child] of [
    ["parent", ids.kebeh],
    ["otherParent", ids.garmai],
  ] as const) {
    const guardian = await id(
      `insert into ${s}.guardians (first_name, last_name, user_id) values ('Parent', 'Doe', $1) returning id`,
      [users[parent]],
    );
    await sql.unsafe(
      `insert into ${s}.student_guardians (student_id, guardian_id, is_primary) values ($1, $2, true)`,
      [child, guardian],
    );
  }
  await as(
    "finance",
    `insert into ${s}.fee_structures (academic_year_id, applies_to, item, amount_minor, currency) values ($1, 'all', 'Tuition', 50000, 'USD')`,
    [ids.year],
  );
  await as("finance", `select ${s}.generate_term_invoices($1)`, [ids.term]);
  const invoiceOf = (studentId: string) =>
    id(`select id from ${s}.invoices where party_id = $1`, [studentId]);
  ids.invoice = await invoiceOf(ids.kebeh);
  ids.otherInvoice = await invoiceOf(ids.garmai);
  const lesson = (n: number, isBreak: boolean) =>
    id(
      `insert into ${s}.school_periods (sort_order, name, starts_at, ends_at, is_break) values ($1, 'Period', $2::text::time, $3::text::time, $4) returning id`,
      [n, `${String(7 + n)}:00`, `${String(7 + n)}:45`, isBreak],
    );
  ids.lesson1 = await lesson(1, false);
  ids.break = await lesson(2, true);
});

afterAll(async () => {
  await dropSchemas(sql, s);
  await deleteTestUsers(keys, ...Object.values(users));
  await Promise.all([sql, ...others].map((connection) => connection.end()));
});

describe("Y1: the Principal approves grades", () => {
  const score = (user: User, studentId: string, period: string, value: number) =>
    as(
      user,
      `insert into ${s}.period_scores (id, student_id, section_subject_id, marking_period_id, score, entered_by)
       values (gen_random_uuid(), $1, $2, $3, $4, $5)`,
      [studentId, ids.math, period, value, users[user]],
    );
  const call = (user: User, fn: string, ...rest: unknown[]) =>
    as(
      user,
      `select ${s}.${fn}($1, $2${rest.map((_, i) => `, $${String(i + 3)}`).join("")}) as n`,
      [ids.math, ids.p1, ...rest],
    );
  const statuses = async () =>
    (
      await sql.unsafe<{ status: string }[]>(
        `select distinct status from ${s}.period_scores where section_subject_id = $1 and marking_period_id = $2`,
        [ids.math, ids.p1],
      )
    ).map((r) => r.status);

  it("only the subject's teacher enters and submits (SCH-02)", async () => {
    await score("teacher", ids.kebeh, ids.p1, 88);
    await score("teacher", ids.sando, ids.p1, 71);
    for (const user of ALL.filter((u) => u !== "teacher")) {
      await expect(score(user, ids.kebeh, ids.p2, 90), user).rejects.toThrow(
        /not assigned|row-level security/,
      );
      await expect(call(user, "submit_period_scores"), user).rejects.toThrow(/assigned teacher/);
    }
    await call("teacher", "submit_period_scores");
    expect(await statuses()).toEqual(["submitted"]);
  });

  it("nobody else approves, sends back, reopens or locks, the Registrar and Admin included", async () => {
    for (const user of ALL.filter((u) => u !== "principal")) {
      for (const [fn, ...rest] of [
        ["approve_period_scores"],
        ["lock_period_scores"],
        ["reopen_period_scores", "Please check"],
      ] as const) {
        await expect(call(user, fn, ...rest), `${user} ${fn}`).rejects.toThrow(
          /Only the Principal/,
        );
      }
    }
    expect(await statuses()).toEqual(["submitted"]);
  });

  it("the Principal sends back with a reason the teacher can read", async () => {
    await expect(call("principal", "reopen_period_scores", "  ")).rejects.toThrow(/reason/);
    await call("principal", "reopen_period_scores", "Two grades look swapped");
    expect(await statuses()).toEqual(["draft"]);
    const [row] = await as<{ sent_back_reason: string }>(
      "teacher",
      `select sent_back_reason from ${s}.period_scores where marking_period_id = $1 limit 1`,
      [ids.p1],
    );
    expect(row?.sent_back_reason).toBe("Two grades look swapped");
    expect(await count("admin", `${s}.audit_events where reason = 'Two grades look swapped'`)).toBe(
      2,
    );
    await expect(
      as("teacher", `update ${s}.period_scores set sent_back_reason = null`),
    ).rejects.toThrow(/permission denied/);
  });

  it("approval publishes at once and families see their own child only", async () => {
    expect(await count("parent", `${s}.period_scores`)).toBe(0);
    await call("teacher", "submit_period_scores");
    expect(await count("parent", `${s}.period_scores`)).toBe(0);
    await call("principal", "approve_period_scores");
    expect(await statuses()).toEqual(["locked"]);
    const [row] = await sql.unsafe<{ approved_by: string; clean: boolean }[]>(
      `select approved_by, sent_back_reason is null as clean from ${s}.period_scores where marking_period_id = $1 limit 1`,
      [ids.p1],
    );
    expect(row).toEqual({ approved_by: users.principal, clean: true });
    expect(await count("parent", `${s}.period_scores`)).toBe(1);
    expect(await count("student", `${s}.period_scores`)).toBe(1);
    expect(await count("otherParent", `${s}.period_scores`)).toBe(0);
    expect(await count("finance", `${s}.period_scores`)).toBe(0);
    for (const user of ["admin", "registrar", "principal"] as const) {
      expect(await count(user, `${s}.period_scores`), user).toBe(2);
    }
    await expect(
      as("teacher", `update ${s}.period_scores set score = 99 where marking_period_id = $1`, [
        ids.p1,
      ]),
    ).rejects.toThrow(/cannot be changed/);
  });

  it("a published period keeps its weight; one without published grades may change", async () => {
    const weight = (user: "admin" | "registrar", period: string, value: number) =>
      as(user, `update ${s}.marking_periods set weight = $2 where id = $1`, [period, value]);
    for (const user of ["admin", "registrar"] as const) {
      await expect(weight(user, ids.p1, 5), user).rejects.toThrow(/published/);
    }
    await as("registrar", `update ${s}.marking_periods set name = name where id = $1`, [ids.p1]);
    await weight("registrar", ids.p2, 2);
    await weight("registrar", ids.p2, 1);
  });

  it("nobody approves a subject they teach, the Principal included", async () => {
    await sql.unsafe(
      `insert into ${s}.memberships (user_id, role, display_name) values ($1, 'principal', 'Both')`,
      [users.teacher],
    );
    await score("teacher", ids.kebeh, ids.p2, 80);
    await score("teacher", ids.sando, ids.p2, 80);
    await as("teacher", `select ${s}.submit_period_scores($1, $2)`, [ids.math, ids.p2]);
    await expect(
      as("teacher", `select ${s}.approve_period_scores($1, $2)`, [ids.math, ids.p2]),
    ).rejects.toThrow(/subject you teach/);
    await sql.unsafe(`delete from ${s}.memberships where user_id = $1 and role = 'principal'`, [
      users.teacher,
    ]);
  });

  it("the Principal may ask for a rank; the Finance Admin may not", async () => {
    const rank = (user: User) =>
      as(user, `select * from ${s}.student_rank($1, $2)`, [ids.kebeh, ids.term]);
    expect(await rank("principal")).toEqual([{ rank: 1, out_of: 2 }]);
    expect(await rank("finance")).toEqual([]);
  });
});

describe("Y2: only the Finance Admin changes money", () => {
  it("Admin and Principal look; the Registrar, teachers and other families see nothing", async () => {
    for (const table of ["invoices", "invoice_lines", "term_invoices"]) {
      for (const user of ["admin", "principal", "finance"] as const) {
        expect(await count(user, `${s}.${table}`), `${user} ${table}`).toBe(3);
      }
      for (const user of ["registrar", "teacher"] as const) {
        expect(await count(user, `${s}.${table}`), `${user} ${table}`).toBe(0);
      }
    }
    expect(await count("parent", `${s}.invoices`)).toBe(1);
    expect(await count("registrar", `${s}.fee_structures`)).toBe(0);
    expect(await count("principal", `${s}.fee_structures`)).toBe(1);
    const [due] = await as<{ n: number }>(
      "registrar",
      `select coalesce(sum(balance_minor), 0)::int as n from ${s}.student_balances`,
    );
    expect(due?.n).toBe(0);
  });

  it("no one else creates fees, invoices, payments or voids", async () => {
    await refusedForOthers(
      ["finance"],
      `insert into ${s}.fee_structures (academic_year_id, applies_to, item, amount_minor, currency) values ('${ids.year}', 'all', 'Extra', 100, 'USD')`,
    );
    await refusedForOthers(["finance"], `select ${s}.generate_term_invoices('${ids.term}')`);
    for (const user of ALL.filter((u) => u !== "finance")) {
      await expect(
        as(user, `select * from ${s}.record_payment(gen_random_uuid(), $1, 100, 'USD', 'cash')`, [
          ids.invoice,
        ]),
        user,
      ).rejects.toThrow(NO_BILLING);
      await expect(
        as(user, `select ${s}.void_invoice($1, 'No')`, [ids.invoice]),
        user,
      ).rejects.toThrow(NO_BILLING);
    }
  });
});

describe("Y3: payments wait for a check", () => {
  const submit = (
    user: User,
    checkId: string,
    amount: number,
    reference: string,
    invoice = ids.invoice,
    method = "mobile_money",
    connection = sql,
  ) =>
    as(
      user,
      `select ${s}.submit_payment_check($1, $2, $3, 'USD', $4, $5)`,
      [checkId, invoice, amount, method, reference],
      connection,
    );
  const confirm = (user: User, checkId: string, connection = sql) =>
    as<{ payment_id: string; receipt_number: string; invoice_status: string }>(
      user,
      `select * from ${s}.confirm_payment_check($1)`,
      [checkId],
      connection,
    );
  const paid = async (invoice = ids.invoice) => {
    const [row] = await sql.unsafe<{ n: number }[]>(
      `select paid_minor::int as n from ${s}.invoice_balances where invoice_id = $1`,
      [invoice],
    );
    return row?.n;
  };
  const first = crypto.randomUUID();

  it("only the Finance Admin submits, confirms and rejects", async () => {
    await submit("finance", first, 20000, "MM-7781 02");
    for (const user of ALL.filter((u) => u !== "finance")) {
      for (const attempt of [
        () => submit(user, crypto.randomUUID(), 100, `X-${user}`),
        () => confirm(user, first),
        () => as(user, `select ${s}.reject_payment_check($1, 'No')`, [first]),
        () => as(user, `update ${s}.payment_checks set status = 'confirmed', decided_at = now()`),
      ]) {
        await expect(attempt(), user).rejects.toThrow(NO_BILLING);
      }
    }
    // The table itself cannot be written, not even by the Finance Admin.
    await expect(
      as("finance", `update ${s}.payment_checks set amount_minor = 1 where id = $1`, [first]),
    ).rejects.toThrow(/permission denied/);
  });

  it("waiting money does not count, and only the family concerned sees it", async () => {
    expect(await paid()).toBe(0);
    expect(await count("finance", `${s}.payments`)).toBe(0);
    for (const user of ["admin", "principal", "finance", "parent", "student"] as const) {
      expect(await count(user, `${s}.payment_checks`), user).toBe(1);
    }
    for (const user of ["registrar", "teacher", "otherParent"] as const) {
      expect(await count(user, `${s}.payment_checks`), user).toBe(0);
    }
  });

  it("cannot be skipped through record_payment; cash counts at once", async () => {
    await expect(
      as(
        "finance",
        `select * from ${s}.record_payment(gen_random_uuid(), $1, 100, 'USD', 'bank', 'B-1')`,
        [ids.invoice],
      ),
    ).rejects.toThrow(/wait for a check/);
    // The id of a check that still waits does not help either.
    await expect(
      as(
        "finance",
        `select * from ${s}.record_payment($2, $1, 20000, 'USD', 'mobile_money', 'MM-7781 02')`,
        [ids.invoice, first],
      ),
    ).rejects.toThrow(/wait for a check/);
    await as(
      "finance",
      `select * from ${s}.record_payment(gen_random_uuid(), $1, 5000, 'USD', 'cash')`,
      [ids.otherInvoice],
    );
    expect(await paid(ids.otherInvoice)).toBe(5000);
  });

  it("refuses a reference used before, however it is typed, and too much money", async () => {
    await expect(
      submit("finance", crypto.randomUUID(), 100, "mm 778102", ids.otherInvoice),
    ).rejects.toThrow(/already used/);
    await expect(submit("finance", crypto.randomUUID(), 30001, "MM-2")).rejects.toThrow(
      /more than the balance/,
    );
    await expect(submit("finance", crypto.randomUUID(), 100, " - ")).rejects.toThrow(/reference/);
    await expect(
      submit("finance", crypto.randomUUID(), 100, "C-1", ids.invoice, "cash"),
    ).rejects.toThrow(/Cash does not need a check/);
    await expect(submit("finance", crypto.randomUUID(), 0, "Z-1")).rejects.toThrow(/zero/);
  });

  it("the same submission twice is one check; the same id for something else is refused", async () => {
    await submit("finance", first, 20000, "MM-778102");
    expect(await count("finance", `${s}.payment_checks`)).toBe(1);
    await expect(submit("finance", first, 100, "MM-778102")).rejects.toThrow(/already used/);
  });

  it("two people entering one reference at once: one is refused", async () => {
    const results = await Promise.allSettled([
      submit("finance", crypto.randomUUID(), 100, "SAME-1", ids.invoice),
      submit("finance", crypto.randomUUID(), 100, "SAME-1", ids.otherInvoice, "bank", others[0]),
    ]);
    const refused = results.filter((r) => r.status === "rejected");
    expect(refused).toHaveLength(1);
    expect(String(refused[0]?.reason)).toMatch(/reference was already used/);
  });

  it("two confirmations at once give one payment and one receipt", async () => {
    const results = (
      await Promise.all([sql, ...others].map((c) => confirm("finance", first, c)))
    ).flat();
    expect(new Set(results.map((r) => r.receipt_number)).size).toBe(1);
    expect(results.every((r) => r.payment_id === first)).toBe(true);
    expect(await count("finance", `${s}.payments where id = $1`, [first])).toBe(1);
    expect(await count("finance", `${s}.receipts where payment_id = $1`, [first])).toBe(1);
    expect(await paid()).toBe(20000);
    const [row] = await sql.unsafe<{ status: string; decided_by: string }[]>(
      `select status, decided_by from ${s}.payment_checks where id = $1`,
      [first],
    );
    expect(row).toEqual({ status: "confirmed", decided_by: users.finance });
  });

  it("a confirmed payment cannot be rejected and its reference stays used", async () => {
    await expect(
      as("finance", `select ${s}.reject_payment_check($1, 'Late')`, [first]),
    ).rejects.toThrow(/already confirmed/);
    await expect(
      submit("finance", crypto.randomUUID(), 100, "MM778102", ids.otherInvoice),
    ).rejects.toThrow(/already used/);
  });

  it("a rejection needs a reason, tells the family, changes no balance and frees the reference", async () => {
    const wrong = crypto.randomUUID();
    await submit("finance", wrong, 10000, "MM-900");
    await expect(
      as("finance", `select ${s}.reject_payment_check($1, ' ')`, [wrong]),
    ).rejects.toThrow(/reason/);
    await as("finance", `select ${s}.reject_payment_check($1, 'Not on the statement')`, [wrong]);
    expect(await paid()).toBe(20000);
    const [seen] = await as<{ reject_reason: string }>(
      "parent",
      `select reject_reason from ${s}.payment_checks where id = $1`,
      [wrong],
    );
    expect(seen?.reject_reason).toBe("Not on the statement");
    await expect(confirm("finance", wrong)).rejects.toThrow(/rejected/);
    await submit("finance", crypto.randomUUID(), 10000, "MM-900");
  });

  it("a check that no longer fits the balance is refused and keeps waiting", async () => {
    const late = crypto.randomUUID();
    await submit("finance", late, 40000, "LATE-1", ids.otherInvoice);
    await as(
      "finance",
      `select * from ${s}.record_payment(gen_random_uuid(), $1, 45000, 'USD', 'cash')`,
      [ids.otherInvoice],
    );
    await expect(confirm("finance", late)).rejects.toThrow();
    const [row] = await sql.unsafe<{ status: string }[]>(
      `select status from ${s}.payment_checks where id = $1`,
      [late],
    );
    expect(row?.status).toBe("waiting");
  });
});

describe("the list of payments", () => {
  const list = (user: User, where = "true") =>
    as<{ id: string; status: string; first_name: string | null; receipt_number: string | null }>(
      user,
      `select id, status, first_name, receipt_number from ${s}.payment_list where ${where} order by id`,
    );

  it("shows every payment once: counting, waiting or rejected", async () => {
    const all = await list("finance");
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length);
    const tally = (status: string) => all.filter((p) => p.status === status).length;
    // The same numbers as the tables: a confirmed check is its payment, not a second line.
    const table = (from: string) => count("finance", `${s}.${from}`);
    expect(tally("confirmed")).toBe(await table("payments where status = 'posted'"));
    expect(tally("void")).toBe(await table("payments where status = 'void'"));
    expect(tally("waiting")).toBe(await table("payment_checks where status = 'waiting'"));
    expect(tally("rejected")).toBe(await table("payment_checks where status = 'rejected'"));
    for (const p of all) expect(p.receipt_number !== null).toBe(/confirmed|void/.test(p.status));
    const counts = await as<{ status: string; payments: number }>(
      "finance",
      `select status, sum(payments)::int as payments from ${s}.payment_counts() group by status`,
    );
    for (const c of counts) expect(c.payments, c.status).toBe(tally(c.status));
  });

  it("finds a reference however it is typed", async () => {
    for (const typed of ["mm-7781", "mm7781"])
      expect(await list("finance", `search_text like '%${typed}%'`), typed).not.toHaveLength(0);
  });

  it("is open to the Admin and Principal, a family sees its own, others nothing", async () => {
    const all = (await list("finance")).length;
    for (const user of ["admin", "principal"] as const)
      expect(await list(user), user).toHaveLength(all);
    const family = await list("parent");
    expect(family.length).toBeGreaterThan(0);
    expect(family.length).toBeLessThan(all);
    expect(new Set(family.map((p) => p.first_name))).toEqual(new Set(["Kebeh"]));
    for (const user of ["registrar", "teacher"] as const)
      expect(await list(user), user).toHaveLength(0);
  });

  it("names who entered a payment only for those who may see money", async () => {
    const names = (user: User) =>
      as<{ display_name: string }>(
        user,
        `select display_name from ${s}.payment_people(array[$1, $2]::uuid[])`,
        [users.finance, users.parent],
      );
    // The parent's id is not staff, so it gives no name.
    for (const user of ["finance", "admin", "principal"] as const)
      expect(await names(user), user).toEqual([{ display_name: "finance" }]);
    for (const user of ["registrar", "teacher", "parent", "student"] as const)
      expect(await names(user), user).toEqual([]);
  });
});

describe("admissions", () => {
  const admit = (
    user: User,
    student: object,
    guardians: object[],
    papers: string[],
    draft?: string,
  ) =>
    as<{ id: string }>(
      user,
      `select ${s}.admit_with_guardians($1::text::jsonb, $2, $3::text::jsonb, $4, $5) as id`,
      [JSON.stringify(student), ids.section, JSON.stringify(guardians), papers, draft ?? null],
    );
  const mother = {
    first_name: "Mary",
    last_name: "Toe",
    relationship: "Mother",
    whatsapp: "+231770000001",
  };

  it("saves the student, class, several guardians and papers together and ends the draft", async () => {
    const [draft] = await as<{ id: string }>(
      "registrar",
      `insert into ${s}.admission_drafts (data, step) values ('{"first_name": "Hawa"}', 2) returning id`,
    );
    const known = await id(`select id from ${s}.guardians where user_id = $1`, [users.parent]);
    const student = {
      id: crypto.randomUUID(),
      first_name: " Hawa ",
      last_name: "Toe",
      nationality: "Liberian",
      emergency_name: "Uncle Toe",
      emergency_phone: "+231770000002",
    };
    const guardians = [mother, { id: known, is_primary: true }];
    const [row] = await admit(
      "registrar",
      student,
      guardians,
      ["photos", "photos", "birth_certificate"],
      draft?.id,
    );
    expect(row?.id).toBe(student.id);
    const [saved] = await as<Record<string, unknown>>(
      "registrar",
      `select st.first_name, st.nationality, st.student_number <> '' as numbered,
         (select count(*)::int from ${s}.student_placements p where p.student_id = st.id) as placed,
         (select count(*)::int from ${s}.student_papers p where p.student_id = st.id) as papers,
         (select array_agg(g.guardian_id = $2 order by g.is_primary desc) from ${s}.student_guardians g where g.student_id = st.id) as known_first
       from ${s}.students st where st.id = $1`,
      [student.id, known],
    );
    expect(saved).toEqual({
      first_name: "Hawa",
      nationality: "Liberian",
      numbered: true,
      placed: 1,
      papers: 2,
      known_first: [true, false],
    });
    expect(await count("registrar", `${s}.admission_drafts`)).toBe(0);
    // Sent twice (a double tap): one student.
    await admit("registrar", student, guardians, []);
    expect(await count("registrar", `${s}.students where last_name = 'Toe'`)).toBe(1);
  });

  it("saves nothing when a step fails", async () => {
    await expect(
      admit("registrar", { first_name: "Half", last_name: "Way" }, [mother], ["passport"]),
    ).rejects.toThrow(/check constraint/);
    await expect(
      admit("registrar", { first_name: "Half", last_name: "Way" }, [{ first_name: "Only" }], []),
    ).rejects.toThrow(/null value/);
    expect(await count("registrar", `${s}.students where first_name = 'Half'`)).toBe(0);
  });

  it("is for the Registrar and Admin; drafts and papers stay in the office", async () => {
    await as("registrar", `insert into ${s}.admission_drafts (data) values ('{"a": 1}')`);
    for (const user of ALL.filter((u) => u !== "registrar" && u !== "admin")) {
      await expect(admit(user, { first_name: "A", last_name: "B" }, [], []), user).rejects.toThrow(
        /Only the Registrar/,
      );
      expect(await count(user, `${s}.admission_drafts`), user).toBe(0);
      expect(await count(user, `${s}.student_papers`), user).toBe(user === "principal" ? 2 : 0);
      await expect(
        as(user, `insert into ${s}.admission_drafts (data) values ('{}')`),
        user,
      ).rejects.toThrow(NOT_ALLOWED);
    }
  });

  it("the Principal reads every student and changes none", async () => {
    expect(await count("principal", `${s}.students`)).toBe(
      await count("registrar", `${s}.students`),
    );
    await as("principal", `update ${s}.students set phone = '1'`);
    expect(await count("principal", `${s}.students where phone = '1'`)).toBe(0);
    await expect(
      as("principal", `insert into ${s}.students (first_name, last_name) values ('A', 'B')`),
    ).rejects.toThrow(NOT_ALLOWED);
    expect(await count("principal", `${s}.audit_events`)).toBe(0);
    expect(
      await count("principal", `${s}.memberships where user_id <> $1`, [users.principal]),
    ).toBe(0);
  });
});

describe("student photos", () => {
  const path = (student: string) => `students/${student}/${randomUUID()}.jpg`;
  const setPhoto = (user: User, student: string, to: string | null) =>
    as<{ old: string | null }>(user, `select ${s}.set_student_photo($1, $2, 1000) as old`, [
      student,
      to,
    ]);
  const photos = (user: User) =>
    as<{ owner_id: string }>(
      user,
      `select owner_id from ${s}.files where owner_table = 'students'`,
    );

  it("only the Registrar and the Admin change them", async () => {
    for (const user of ALL.filter((u) => u !== "registrar" && u !== "admin")) {
      await expect(setPhoto(user, ids.kebeh, path(ids.kebeh)), user).rejects.toThrow(
        /Only the Registrar/,
      );
    }
    await expect(
      as(
        "registrar",
        `insert into ${s}.files (bucket_path, owner_table, owner_id, mime_type, size_bytes)
         values ('x', 'students', $1, 'image/jpeg', 1)`,
        [ids.kebeh],
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("a new photo replaces the old record and hands back its path", async () => {
    const [first, second] = [path(ids.kebeh), path(ids.kebeh)];
    expect((await setPhoto("registrar", ids.kebeh, first))[0]?.old).toBeNull();
    expect((await setPhoto("admin", ids.kebeh, second))[0]?.old).toBe(first);
    expect(await photos("registrar")).toEqual([{ owner_id: ids.kebeh }]);
  });

  it("the office sees photos; teachers, students and families do not", async () => {
    for (const user of ["admin", "registrar", "principal", "finance"] as const)
      expect(await photos(user), user).toHaveLength(1);
    for (const user of ["teacher", "student", "parent", "otherParent"] as const)
      expect(await photos(user), user).toHaveLength(0);
  });

  it("refuses a path outside the student's own folder", async () => {
    for (const bad of [
      path(ids.sando),
      `students/${ids.kebeh}/../${ids.sando}/${randomUUID()}.jpg`,
      `students/${ids.kebeh}/${randomUUID()}.svg`,
      `receipts/${randomUUID()}.jpg`,
      "",
    ])
      await expect(setPhoto("registrar", ids.kebeh, bad), bad).rejects.toThrow(/folder/);
  });

  it("removing it leaves no record, and removing nothing is fine", async () => {
    expect((await setPhoto("registrar", ids.kebeh, null))[0]?.old).toMatch(/^students\//);
    expect(await photos("registrar")).toHaveLength(0);
    expect((await setPhoto("registrar", ids.kebeh, null))[0]?.old).toBeNull();
  });
});

describe("calendar", () => {
  it("everyone reads it; the Registrar, Admin and Principal write it", async () => {
    const insert = `insert into ${s}.calendar_events (title, kind, starts_on, ends_on) values ('Parents meeting', 'meeting', current_date, current_date)`;
    const editors: User[] = ["registrar", "admin", "principal"];
    for (const user of editors) await as(user, insert);
    await refusedForOthers(editors, insert);
    for (const user of ALL) expect(await count(user, `${s}.calendar_events`), user).toBe(3);
    await expect(
      as(
        "principal",
        `insert into ${s}.calendar_events (title, starts_on, ends_on) values ('Backwards', current_date, current_date - 1)`,
      ),
    ).rejects.toThrow(/check constraint/);
  });
});

describe("timetable", () => {
  const slot = (
    user: User,
    subject: string,
    weekday: number,
    period = ids.lesson1,
    connection = sql,
  ) =>
    as(
      user,
      `insert into ${s}.timetable_slots (section_subject_id, weekday, school_period_id) values ($1, $2, $3)`,
      [subject, weekday, period],
      connection,
    );

  it("one lesson per class and one class per teacher at a time", async () => {
    await slot("registrar", ids.math, 1);
    await expect(slot("registrar", ids.english, 1)).rejects.toThrow(/class already has a lesson/);
    await expect(slot("registrar", ids.mathB, 1)).rejects.toThrow(
      "teacher already teaches Grade 11 A at this time",
    );
    await slot("registrar", ids.mathB, 2);
    await slot("registrar", ids.english, 2);
    await expect(slot("registrar", ids.math, 3, ids.break)).rejects.toThrow(/break/);
  });

  it("holds when two people add lessons at the same moment", async () => {
    const results = await Promise.allSettled([
      slot("registrar", ids.math, 4),
      slot("admin", ids.mathB, 4, ids.lesson1, others[0]),
    ]);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
  });

  it("a new teacher takes over the lessons, unless they are busy then", async () => {
    // The other teacher has English in A on Tuesday, when B has Mathematics.
    await expect(
      as("registrar", `update ${s}.section_subjects set teacher_id = $1 where id = $2`, [
        users.otherTeacher,
        ids.mathB,
      ]),
    ).rejects.toThrow(/already teaches Grade 11 A/);
    await as("registrar", `update ${s}.section_subjects set teacher_id = null where id = $1`, [
      ids.mathB,
    ]);
    expect(await count("teacher", `${s}.timetable_slots where teacher_id is null`)).toBeGreaterThan(
      0,
    );
  });

  it("everyone reads it; only the Registrar and Admin change it", async () => {
    for (const user of ALL) {
      expect(await count(user, `${s}.timetable_slots`), user).toBeGreaterThan(0);
    }
    for (const user of ALL.filter((u) => u !== "registrar" && u !== "admin")) {
      await expect(slot(user, ids.english, 5), user).rejects.toThrow(NOT_ALLOWED);
    }
  });

  it("reads the week of a class or a teacher with names, for members only", async () => {
    const week = (user: User, args: string, params: unknown[]) =>
      as<{ class: string; subject: string; teacher: string | null }>(
        user,
        `select * from ${s}.timetable(${args})`,
        params,
      );
    // The parent sees who teaches when, although the staff list is closed to parents.
    const lessons = await week("parent", "$1, p_section => $2", [ids.year, ids.section]);
    expect(lessons.length).toBeGreaterThan(0);
    expect(new Set(lessons.map((l) => l.class))).toEqual(new Set(["Grade 11 A"]));
    expect(lessons.find((l) => l.subject === "English")?.teacher).toBe("otherTeacher");
    const own = await week("teacher", "$1, p_teacher => $2", [ids.year, users.teacher]);
    expect(own.length).toBeGreaterThan(0);
    expect(new Set(own.map((l) => l.teacher))).toEqual(new Set(["teacher"]));
    // Neither a class nor a teacher: nothing, not the whole school.
    expect(await week("admin", "$1", [ids.year])).toHaveLength(0);
    await expect(
      sql.begin(async (tx) => {
        await tx.unsafe("set local role anon");
        await tx.unsafe(`select * from ${s}.timetable($1, $2)`, [ids.year, ids.section]);
      }),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("attendance by class", () => {
  it("counts each class for the office; a teacher counts own classes; families nothing", async () => {
    const mark = (user: User, section: string, student: string, status: string) =>
      as(
        user,
        `insert into ${s}.attendance (id, class_ref_type, class_ref_id, student_id, date, status) values (gen_random_uuid(), 'section', $1, $2, current_date, $3)`,
        [section, student, status],
      );
    await mark("teacher", ids.section, ids.kebeh, "late");
    await mark("teacher", ids.section, ids.sando, "absent");
    await mark("otherTeacher", ids.sectionB, ids.garmai, "present");
    const day = (user: User) =>
      as<Record<string, unknown>>(
        user,
        `select class, present, late, absent, excused from ${s}.attendance_by_class(current_date)`,
      );
    const a = { class: "Grade 11 A", present: 0, late: 1, absent: 1, excused: 0 };
    for (const user of ["admin", "principal", "registrar"] as const) {
      expect(await day(user), user).toEqual([
        a,
        {
          class: "Grade 11 B",

          present: 1,
          late: 0,
          absent: 0,
          excused: 0,
        },
      ]);
    }
    expect((await day("teacher")).find((c) => c.class === "Grade 11 A")).toEqual(a);
    expect(await day("otherParent")).not.toContainEqual(expect.objectContaining({ absent: 1 }));
    const [first] = await as<{ students: number }>(
      "admin",
      `select students from ${s}.attendance_by_class(current_date)`,
    );
    expect(first?.students).toBe(
      await count("admin", `${s}.student_placements where section_id = $1`, [ids.section]),
    );
    // A day outside the school year has no classes.
    expect(
      await as("admin", `select * from ${s}.attendance_by_class(current_date + 900)`),
    ).toHaveLength(0);
  });
});

describe("report card remarks", () => {
  const remark = (user: User, author: string, studentId = ids.kebeh) =>
    as(
      user,
      `insert into ${s}.report_remarks (student_id, term_id, author, remark, written_by) values ($1, $2, $3, 'Works hard', $4)`,
      [studentId, ids.term, author, users[user]],
    );

  it("the homeroom teacher and the Principal each write their own", async () => {
    await remark("teacher", "class_teacher");
    await remark("principal", "principal");
    await expect(remark("teacher", "class_teacher", ids.garmai)).rejects.toThrow(NOT_ALLOWED);
    await expect(remark("teacher", "principal", ids.sando)).rejects.toThrow(NOT_ALLOWED);
    await expect(remark("principal", "class_teacher", ids.sando)).rejects.toThrow(NOT_ALLOWED);
    for (const user of [
      "admin",
      "registrar",
      "otherTeacher",
      "finance",
      "parent",
      "student",
    ] as const) {
      await expect(remark(user, "class_teacher", ids.sando), user).rejects.toThrow(NOT_ALLOWED);
    }
  });

  it("families read them once grades are published, for their own child", async () => {
    await remark("otherTeacher", "class_teacher", ids.garmai);
    expect(await count("parent", `${s}.report_remarks`)).toBe(2);
    expect(await count("student", `${s}.report_remarks`)).toBe(2);
    // Garmai has no published grades yet.
    expect(await count("otherParent", `${s}.report_remarks`)).toBe(0);
    expect(await count("finance", `${s}.report_remarks`)).toBe(0);
    expect(await count("teacher", `${s}.report_remarks`)).toBe(2);
    expect(await count("registrar", `${s}.report_remarks`)).toBe(3);
  });

  it("the class report shows averages and remarks to the class teacher and the office", async () => {
    const report = (user: User, sectionId = ids.section) =>
      as<{
        student_id: string;
        average: string | null;
        subjects: number;
        class_teacher_remark: string | null;
        principal_remark: string | null;
      }>(user, `select * from ${s}.class_report($1, $2)`, [sectionId, ids.term]);
    const own = await report("teacher");
    const kebeh = own.find((r) => r.student_id === ids.kebeh);
    expect(kebeh).toMatchObject({
      class_teacher_remark: "Works hard",
      principal_remark: "Works hard",
    });
    // The same average as from the published grades, one subject at a time.
    const [expected] = await sql.unsafe<{ average: string; subjects: number }[]>(
      `select round(avg(a), 2) as average, count(*)::int as subjects from (
         select round(avg(score), 2) as a from ${s}.period_scores
         where student_id = $1 and status = 'locked' group by section_subject_id) x`,
      [ids.kebeh],
    );
    expect(kebeh).toMatchObject({ average: expected?.average, subjects: expected?.subjects });
    for (const user of ["principal", "registrar", "admin"] as const)
      expect(await report(user), user).toEqual(own);
    // Not another teacher's class, though this teacher teaches Mathematics there.
    expect(await report("teacher", ids.sectionB)).toHaveLength(0);
    for (const user of ["otherTeacher", "finance", "parent", "student"] as const)
      expect(await report(user), user).toHaveLength(0);
  });

  it("names the class teacher for every member, and the rank for the Principal", async () => {
    for (const user of ["parent", "student", "registrar"] as const)
      expect(await as(user, `select ${s}.class_teacher($1) as name`, [ids.section]), user).toEqual([
        { name: "teacher" },
      ]);
    const rank = (user: User) =>
      as(user, `select * from ${s}.student_rank($1, $2)`, [ids.kebeh, ids.term]);
    expect(await rank("principal")).toHaveLength(1);
    expect(await rank("parent")).toHaveLength(1);
    for (const user of ["teacher", "finance", "otherParent"] as const)
      expect(await rank(user), user).toHaveLength(0);
  });
});

describe("the activity log and the reports", () => {
  type Change = {
    table: string;
    action: string;
    count: number;
    student: string | null;
    class: string | null;
    subject: string | null;
    after: Record<string, unknown> | null;
  };
  type Entry = { at: Date; actor_name: string | null; actor_roles: string[]; changes: Change[] };
  const log = (user: User, args = "") =>
    as<Entry>(user, `select * from ${s}.activity_log(${args})`);

  it("is for the Admin only, whoever asks for whatever", async () => {
    expect((await log("admin")).length).toBeGreaterThan(5);
    for (const user of [
      "principal",
      "registrar",
      "finance",
      "teacher",
      "parent",
      "student",
    ] as const)
      for (const args of ["", "p_sign_ins => true", `p_student => '${ids.kebeh}'`])
        expect(await log(user, args), `${user} ${args}`).toHaveLength(0);
  });

  it("lists one thing people did once, with names instead of ids", async () => {
    const entries = await log("admin", "p_tables => array['period_scores']");
    const several = entries.flatMap((e) => e.changes).filter((c) => c.count > 1);
    expect(several.length).toBeGreaterThan(0);
    expect(entries.flatMap((e) => e.changes).every((c) => c.table === "period_scores")).toBe(true);
    for (const c of several) expect(c.subject && c.class, "names").toBeTruthy();
    // Newest first, and each time only once per person.
    const times = entries.map((e) => e.at.getTime());
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });

  it("filters by student, with the payments of the student's invoices", async () => {
    const entries = await log("admin", `p_student => '${ids.kebeh}'`);
    const changes = entries.flatMap((e) => e.changes);
    expect(changes.length).toBeGreaterThan(0);
    expect(new Set(changes.map((c) => c.student))).toEqual(new Set([changes[0]?.student]));
    expect(changes.some((c) => c.table === "payment_checks")).toBe(true);
  });

  it("shows sign-ins only when asked, and pages without repeating", async () => {
    await as("admin", `select ${s}.log_login()`);
    const actions = (list: Entry[]) => new Set(list.flatMap((e) => e.changes.map((c) => c.action)));
    expect(actions(await log("admin")).has("login")).toBe(false);
    expect([...actions(await log("admin", "p_sign_ins => true"))]).toEqual(["login"]);
    const all = await log("admin", "p_limit => 200");
    const first = await log("admin", "p_limit => 3");
    expect(first).toEqual(all.slice(0, 3));
  });

  it("the reports follow who may see what", async () => {
    const attendance = (user: User) =>
      as<{ present: number; absent: number; student_id: string }>(
        user,
        `select * from ${s}.attendance_by_student('2000-01-01', '2100-01-01')`,
      );
    const [direct] = await sql.unsafe<{ n: number }[]>(
      `select count(*)::int as n from ${s}.attendance where class_ref_type = 'section' and status = 'present'`,
    );
    const office = await attendance("registrar");
    expect(office.reduce((sum, r) => sum + r.present, 0)).toBe(direct?.n);
    expect(await attendance("finance")).toHaveLength(0);
    for (const r of await attendance("parent")) expect(r.student_id).toBe(ids.kebeh);

    const averages = (user: User) =>
      as<{ section_id: string; average: string; students: number }>(
        user,
        `select * from ${s}.averages_by_class($1)`,
        [ids.term],
      );
    const list = await as<{ average: string | null }>(
      "principal",
      `select average from ${s}.class_report($1, $2)`,
      [ids.section, ids.term],
    );
    const graded = list.flatMap((r) => (r.average === null ? [] : [Number(r.average)]));
    const row = (await averages("principal")).find((r) => r.section_id === ids.section);
    expect(row?.students).toBe(graded.length);
    expect(Number(row?.average)).toBeCloseTo(
      graded.reduce((sum, n) => sum + n, 0) / graded.length,
      1,
    );
    expect(await averages("finance")).toHaveLength(0);
  });
});

describe("with the rules switched off (every school today)", () => {
  beforeAll(async () => {
    await sql.unsafe(`update ${s}.settings set config = '{"principal_approves_grades": "true"}'`);
  });

  it("only the exact value true switches a rule on", async () => {
    const [row] = await as<{ on: boolean }>(
      "admin",
      `select ${s}.school_rule('principal_approves_grades') as on`,
    );
    expect(row?.on).toBe(false);
  });

  it("the Registrar approves and locks in two steps, and the Principal cannot", async () => {
    const params = [ids.math, ids.p2];
    await expect(
      as("principal", `select ${s}.approve_period_scores($1, $2)`, params),
    ).rejects.toThrow(/Only the Registrar/);
    await as("registrar", `select ${s}.approve_period_scores($1, $2)`, params);
    const [row] = await sql.unsafe<{ status: string }[]>(
      `select distinct status from ${s}.period_scores where marking_period_id = $1`,
      [ids.p2],
    );
    expect(row?.status).toBe("approved");
    await as("registrar", `select ${s}.lock_period_scores($1, $2)`, params);
  });

  it("the Admin bills and mobile money counts at once", async () => {
    const invoice = await id(`select id from ${s}.invoices where party_id = $1`, [ids.sando]);
    const [row] = await as<{ invoice_status: string }>(
      "admin",
      `select * from ${s}.record_payment(gen_random_uuid(), $1, 50000, 'USD', 'mobile_money', 'ADM-1')`,
      [invoice],
    );
    expect(row?.invoice_status).toBe("paid");
    expect(await count("registrar", `${s}.fee_structures`)).toBe(1);
  });
});
