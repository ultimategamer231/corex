import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { PageHeader } from "@corex/ui/components/page-header";
import {
  AttentionList,
  type AttentionItem,
  BarSeries,
  ShareList,
} from "@corex/ui/components/dashboard";
import { Stat } from "@corex/ui/components/stat";
import {
  CalendarCheck,
  ClipboardCheck,
  GraduationCap,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import type { Metadata } from "next";
import type * as React from "react";
import Link from "next/link";
import { AnnouncementList } from "@/components/announcement-list";
import { HighSchoolHome } from "@/components/highschool-home";
import { edition } from "@/lib/edition";
import { loadAcademicRecord } from "@/lib/academic";
import { formatGpa } from "@/lib/gpa";
import { money, percent, todayIso } from "@corex/product/format";
import { getSettings } from "@/lib/org";
import { currentTerm, rows, selectAll, termLabel } from "@/lib/queries";
import { MONEY, OFFICE, REGISTRAR, TEACHING } from "@/lib/roles";
import { getRules } from "@/lib/rules";
import { getSession, memberHas } from "@/lib/session";
import type { SchoolDb } from "@/lib/supabase";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ student?: string }>;
}) {
  const { supabase, member } = await getSession();
  if (edition() === "highschool") {
    const { student } = await searchParams;
    return <HighSchoolHome db={supabase} member={member} child={student} />;
  }
  const term = await currentTerm(supabase);
  const registrar = memberHas(member, REGISTRAR);
  const rules = await getRules();
  const editsMoney = memberHas(member, rules.moneyEditors);
  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`Welcome, ${member.displayName}.${term ? ` ${termLabel(term)}.` : ""}`}
        actions={
          <>
            {registrar ? (
              <Link className={buttonVariants({ variant: "accent" })} href="/students/new">
                <UserPlus aria-hidden="true" />
                Admit a student
              </Link>
            ) : null}
            {editsMoney ? (
              <Link className={buttonVariants({ variant: "secondary" })} href="/fees/invoices">
                Record a payment
              </Link>
            ) : null}
            {registrar || memberHas(member, TEACHING) ? (
              <Link className={buttonVariants({ variant: "secondary" })} href="/attendance">
                Take attendance
              </Link>
            ) : null}
          </>
        }
      />
      <div className="flex flex-col gap-8">
        {memberHas(member, OFFICE) ? (
          <OfficeOverview
            db={supabase}
            teaching={registrar}
            money={memberHas(member, MONEY)}
            approver={memberHas(member, rules.gradeApprovers)}
          />
        ) : null}
        {memberHas(member, TEACHING) ? (
          <TeachingOverview db={supabase} userId={member.userId} />
        ) : null}
        {memberHas(member, ["student"]) ? (
          <StudentOverview db={supabase} userId={member.userId} />
        ) : null}
        <section aria-labelledby="news-title" className="flex flex-col gap-3">
          <h2 id="news-title" className="text-xl font-bold">
            Announcements
          </h2>
          <AnnouncementList db={supabase} limit={3} />
        </section>
      </div>
    </>
  );
}

async function count(
  query: PromiseLike<{ count: number | null; error: { message: string } | null }>,
) {
  const { count: n, error } = await query;
  if (error) throw new Error(error.message);
  return n ?? 0;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The last six months as "YYYY-MM" keys, oldest first, ending with the month of `today`. */
function lastSixMonths(today: string): string[] {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7)) - 1;
  return Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(year, month - 5 + i, 1));
    return d.toISOString().slice(0, 7);
  });
}

/** How often each name appears, most frequent first. */
function countBy(names: string[]): { label: string; value: number }[] {
  const tally = new Map<string, number>();
  for (const name of names) tally.set(name, (tally.get(name) ?? 0) + 1);
  return [...tally].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
}

async function OfficeOverview({
  db,
  teaching,
  money: seesMoney,
  approver,
}: {
  db: SchoolDb;
  /** Attendance and course plans. */
  teaching: boolean;
  money: boolean;
  approver: boolean;
}) {
  const settings = await getSettings();
  const today = todayIso(settings.timezone);
  const months = lastSixMonths(today);
  const [students, marked, present, plans, grades, fees, payments, owing, groups] =
    await Promise.all([
      count(
        db.from("students").select("id", { count: "exact", head: true }).eq("status", "active"),
      ),
      teaching
        ? count(
            db.from("attendance").select("id", { count: "exact", head: true }).eq("date", today),
          )
        : 0,
      teaching
        ? count(
            db
              .from("attendance")
              .select("id", { count: "exact", head: true })
              .eq("date", today)
              .in("status", ["present", "late"]),
          )
        : 0,
      teaching
        ? count(
            db
              .from("course_registrations")
              .select("id", { count: "exact", head: true })
              .eq("status", "submitted"),
          )
        : 0,
      approver
        ? count(
            db
              .from("final_grades")
              .select("id", { count: "exact", head: true })
              .in("status", ["submitted", "approved"]),
          )
        : 0,
      seesMoney
        ? db.from("fee_totals").select("currency, collected_minor, outstanding_minor").then(rows)
        : [],
      seesMoney ? db.rpc("fees_by_month", { p_since: `${months[0]}-01` }).then(rows) : [],
      seesMoney ? db.rpc("students_owing").then(rows) : 0,
      selectAll((from, to) =>
        db
          .from("program_enrollments")
          .select("programs(name)")
          .eq("status", "active")
          .order("id")
          .range(from, to),
      ).then((list) => countBy(list.map((e) => e.programs?.name ?? "No program"))),
    ]);

  // One currency per chart (amounts are never added across currencies): USD when the
  // school bills in it, otherwise the currency it does use.
  const chartCurrency = fees.some((f) => f.currency === "USD")
    ? "USD"
    : (fees[0]?.currency ?? "USD");
  const byMonth = new Map(
    payments
      .filter((p) => p.currency === chartCurrency)
      .map((p) => [p.month, p.collected_minor] as const),
  );

  const attention: AttentionItem[] = [];
  if (plans > 0) {
    attention.push({
      icon: <ClipboardCheck />,
      title: `${plans.toLocaleString("en-US")} course ${plans === 1 ? "registration" : "registrations"} to approve`,
      detail: "Submitted by students and waiting for the Registrar",
      href: "/registration",
      action: "Review",
    });
  }
  if (grades > 0) {
    attention.push({
      icon: <GraduationCap />,
      title: `${grades.toLocaleString("en-US")} grades waiting for approval or lock`,
      href: "/grades",
      action: "Open",
    });
  }
  if (owing > 0) {
    attention.push({
      icon: <Wallet />,
      title: `${owing.toLocaleString("en-US")} ${owing === 1 ? "student owes" : "students owe"} fees`,
      detail: "Largest balances first",
      href: "/fees",
      action: "Open",
    });
  }

  return (
    <section aria-labelledby="overview-title" className="flex flex-col gap-4">
      <h2 id="overview-title" className="text-xl font-bold">
        School overview
      </h2>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat icon={<Users />} label="Active students" value={students.toLocaleString("en-US")} />
        {teaching ? (
          <Stat
            icon={<CalendarCheck />}
            label="Attendance today"
            value={percent(present, marked)}
            detail={`${marked} records`}
          />
        ) : null}
        {fees.map((f) => {
          const collected = f.collected_minor ?? 0;
          const outstanding = f.outstanding_minor ?? 0;
          const billed = collected + outstanding;
          return (
            <Stat
              key={f.currency}
              icon={<Wallet />}
              label={`Fees in ${f.currency}`}
              value={money(collected, f.currency ?? "USD")}
              progress={billed > 0 ? (collected / billed) * 100 : undefined}
              detail={`Collected · ${money(outstanding, f.currency ?? "USD")} outstanding`}
            />
          );
        })}
      </div>
      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        {seesMoney ? (
          <BarSeries
            id="fees-chart-title"
            title="Fees collected by month"
            caption={`Last 6 months, in ${chartCurrency}`}
            unit="Collected"
            bars={months.map((m) => ({
              label: MONTHS[Number(m.slice(5, 7)) - 1] ?? m,
              value: (byMonth.get(m) ?? 0) / 100,
              text: money(byMonth.get(m) ?? 0, chartCurrency),
            }))}
          />
        ) : (
          <ShareList
            id="groups-title"
            title="Students by program"
            rows={groups}
            empty="No students placed yet."
          />
        )}
        <AttentionList id="attention-title" items={attention} />
      </div>
      {seesMoney ? (
        <ShareList
          id="groups-title"
          title="Students by program"
          rows={groups}
          empty="No students placed yet."
        />
      ) : null}
    </section>
  );
}

async function TeachingOverview({ db, userId }: { db: SchoolDb; userId: string }) {
  const term = await currentTerm(db);
  if (!term) return null;
  const offerings = rows(
    await db
      .from("course_offerings")
      .select(
        "id, section, courses(code, title), course_registrations(status), final_grades(status)",
      )
      .eq("term_id", term.id)
      .eq("instructor_id", userId)
      .order("section"),
  );
  return (
    <section aria-labelledby="classes-title" className="flex flex-col gap-3">
      <h2 id="classes-title" className="text-xl font-bold">
        My classes, {termLabel(term)}
      </h2>
      {offerings.length === 0 ? (
        <p className="text-muted">You have no classes this term.</p>
      ) : (
        <TableScroll label="My classes">
          <Table>
            <thead>
              <tr>
                <Th>Course</Th>
                <Th>Section</Th>
                <Th>Students</Th>
                <Th>Grades</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {offerings.map((o) => {
                const students = o.course_registrations.filter(
                  (r) => r.status === "approved",
                ).length;
                const statuses = new Set(o.final_grades.map((g) => g.status));
                const gradeStatus = statuses.size === 0 ? "Not started" : [...statuses].join(", ");
                return (
                  <tr key={o.id}>
                    <Td>
                      <span className="font-semibold">{o.courses?.code}</span> {o.courses?.title}
                    </Td>
                    <Td>{o.section}</Td>
                    <Td>{students}</Td>
                    <Td>
                      <Badge>{gradeStatus}</Badge>
                    </Td>
                    <Td className="text-right whitespace-nowrap">
                      <Link
                        className={buttonVariants({ variant: "secondary", size: "sm" })}
                        href={`/attendance?class=${o.id}`}
                      >
                        Attendance
                      </Link>{" "}
                      <Link
                        className={buttonVariants({ variant: "secondary", size: "sm" })}
                        href={`/grades/${o.id}`}
                      >
                        Grades
                      </Link>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </TableScroll>
      )}
    </section>
  );
}

async function StudentOverview({ db, userId }: { db: SchoolDb; userId: string }) {
  const { data: student, error } = await db
    .from("students")
    .select("id, student_number, first_name, last_name")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!student)
    return <p className="text-muted">Your student record is not linked yet. Ask the Registrar.</p>;
  const [record, balances, attendance] = await Promise.all([
    loadAcademicRecord(db, student.id),
    db
      .from("student_balances")
      .select("currency, balance_minor")
      .eq("student_id", student.id)
      .then(rows),
    db.from("attendance").select("status").eq("student_id", student.id).then(rows),
  ]);
  const attended = attendance.filter((a) => a.status === "present" || a.status === "late").length;
  return (
    <section aria-labelledby="me-title" className="flex flex-col gap-3">
      <h2 id="me-title" className="text-xl font-bold">
        My record <span className="text-base font-normal text-muted">{student.student_number}</span>
      </h2>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Cumulative GPA"
          value={formatGpa(record.cgpa)}
          detail={`${record.creditsEarned} credits earned`}
        />
        <Stat
          label="Attendance"
          value={percent(attended, attendance.length)}
          detail={`${attendance.length} records`}
        />
        {balances.length === 0 ? (
          <Stat label="Fee balance" value="Nothing due" />
        ) : (
          balances.map((b) => (
            <Stat
              key={b.currency}
              label={`Fee balance (${b.currency})`}
              value={money(b.balance_minor ?? 0, b.currency ?? "USD")}
            />
          ))
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Link className={buttonVariants({ variant: "primary" })} href="/planning">
          Course planning
        </Link>
        <Link className={buttonVariants({ variant: "secondary" })} href="/grades">
          My grades
        </Link>
      </div>
    </section>
  );
}
