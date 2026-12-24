import type { CurrentMember } from "@corex/core/auth";
import { money, todayIso } from "@corex/product/format";
import { buttonVariants } from "@corex/ui/components/button";
import {
  type AttentionItem,
  AttentionList,
  BarSeries,
  ComingUp,
  Panel,
  RateLine,
  ShareList,
} from "@corex/ui/components/dashboard";
import { PageHeader } from "@corex/ui/components/page-header";
import { Stat } from "@corex/ui/components/stat";
import {
  BarChart3,
  CalendarCheck,
  CalendarX,
  Clock,
  GraduationCap,
  Megaphone,
  Receipt,
  Undo2,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { RecentActivity } from "@corex/product/components/activity-list";
import { StatusBadge } from "@/components/status-badge";
import { loadActivity } from "@/lib/activity";
import {
  addDays,
  clock,
  dayNumber,
  eventDetail,
  greeting,
  hourIn,
  isoWeekday,
  levelRows,
  longDay,
  monthName,
  nextLessonDay,
  shortDay,
  weekdayName,
} from "@/lib/home";
import { getSettings } from "@/lib/org";
import { currentTerm, rows, selectAll, type TermRow } from "@/lib/queries";
import { GRADES_OFFICE, MONEY, OFFICE, REGISTRAR, ROLE_LABEL, type Role } from "@/lib/roles";
import { getRules } from "@/lib/rules";
import { memberHas } from "@/lib/session";
import type { SchoolDb } from "@/lib/supabase";
import { ClassTeacher, FamilyOverview } from "./family-overview";

type Props = { db: SchoolDb; member: CurrentMember };
type HomeProps = Props & {
  /** The child a parent looks at. */
  child?: string;
};

const number = (n: number) => n.toLocaleString("en-US");
/** An amount on a card, without cents. */
const whole = (minor: number, currency: string) =>
  money(Math.round(minor / 100) * 100, currency).replace(/\.\d\d$/, "");

/** The High School dashboard: what each role needs first (docs/school-upgrade-plan.md, S4). */
export async function HighSchoolHome({ db, member, child }: HomeProps) {
  const [settings, term, rules] = await Promise.all([getSettings(), currentTerm(db), getRules()]);
  const today = todayIso(settings.timezone);
  const has = (roles: readonly Role[]) => memberHas(member, roles);
  const office = has(OFFICE);
  const teacher = has(["teacher"]);
  const family = has(["student", "parent"]);
  const actions = [
    has(["super_admin"]) && (
      <Link key="staff" className={buttonVariants({ variant: "secondary" })} href="/settings">
        <UserPlus aria-hidden="true" />
        Add a staff member
      </Link>
    ),
    has(["principal"]) && (
      <Link key="post" className={buttonVariants({ variant: "secondary" })} href="/announcements">
        <Megaphone aria-hidden="true" />
        Post an announcement
      </Link>
    ),
    (has(["registrar"]) || teacher) && (
      <Link
        key="attendance"
        className={buttonVariants({ variant: "secondary" })}
        href="/attendance"
      >
        <CalendarCheck aria-hidden="true" />
        Take attendance
      </Link>
    ),
    has(["registrar"]) && (
      <Link key="admit" className={buttonVariants({ variant: "accent" })} href="/admissions/new">
        <UserPlus aria-hidden="true" />
        Admit a student
      </Link>
    ),
    has(rules.moneyEditors) && has(["bursar"]) && (
      <Link key="pay" className={buttonVariants({ variant: "accent" })} href="/payments/new">
        <Receipt aria-hidden="true" />
        Record a payment
      </Link>
    ),
    has(["super_admin", "principal"]) && (
      <Link key="reports" className={buttonVariants({ variant: "primary" })} href="/reports">
        <BarChart3 aria-hidden="true" />
        See reports
      </Link>
    ),
  ].filter(Boolean);

  return (
    <>
      <PageHeader
        title={`${greeting(hourIn(settings.timezone))}, ${member.displayName.split(" ")[0] ?? ""}`}
        description={`${longDay(today)}${term ? ` · ${term.name}` : ""}`}
        actions={actions.length > 0 ? actions : null}
      />
      <div className="flex flex-col gap-4 md:gap-5">
        {office ? <OfficeHome db={db} member={member} term={term} today={today} /> : null}
        {teacher ? <TeacherHome db={db} member={member} term={term} today={today} /> : null}
        {family ? <FamilyOverview db={db} member={member} term={term} chosen={child} /> : null}
        {teacher || family ? (
          <div className="grid items-start gap-4 md:gap-5 lg:grid-cols-2">
            <News db={db} />
            <div className="flex flex-col gap-4 md:gap-5">
              {family ? <ClassTeacher db={db} member={member} term={term} chosen={child} /> : null}
              <Events db={db} today={today} />
            </div>
          </div>
        ) : null}
      </div>
    </>
  );
}

async function OfficeHome({
  db,
  member,
  term,
  today,
}: Props & { term: TermRow | null; today: string }) {
  const rules = await getRules();
  const has = (roles: readonly Role[]) => memberHas(member, roles);
  const seesAttendance = has([...REGISTRAR, "principal"]);
  const seesGrades = has(GRADES_OFFICE);
  const seesMoney = has(MONEY);
  const editsMoney = has(rules.moneyEditors);
  const approves = has(rules.gradeApprovers);
  const [levels, sections, attendance, missing, fees, waiting, oldest, owing] = await Promise.all([
    term
      ? db
          .from("level_counts")
          .select("name, students")
          .eq("academic_year_id", term.academic_year_id)
          .order("sort_order")
          .then(rows)
      : [],
    term
      ? db
          .from("sections")
          .select("id", { count: "exact", head: true })
          .eq("academic_year_id", term.academic_year_id)
          .then((r) => r.count ?? 0)
      : 0,
    seesAttendance
      ? db.rpc("attendance_by_day", { p_from: addDays(today, -30), p_to: today }).then(rows)
      : [],
    seesAttendance ? db.rpc("classes_without_attendance", { p_day: today }).then(rows) : [],
    seesMoney
      ? db
          .from("fee_totals")
          .select("currency, collected_minor, outstanding_minor")
          .order("currency", { ascending: false })
          .then(rows)
      : [],
    db.rpc("waiting_work").single().then(rows),
    seesGrades && term
      ? db
          .from("grade_sheets")
          .select("section_subject_id, submitted_at")
          .eq("term_id", term.id)
          .eq("status", "submitted")
          .order("submitted_at")
          .limit(1)
          .maybeSingle()
          .then(rows)
      : null,
    editsMoney ? db.rpc("students_owing").then(rows) : 0,
  ]);
  const students = levels.reduce((sum, l) => sum + (l.students ?? 0), 0);
  const first = levels[0]?.name;
  const last = levels[levels.length - 1]?.name;

  const days = attendance.map((d) => {
    const all = d.present + d.late + d.absent + d.excused;
    return { day: d.day, rate: all ? ((d.present + d.late) / all) * 100 : 0 };
  });
  const recorded = days.at(-1)?.day === today ? days.at(-1) : undefined;

  const [sheet, teachers] = await Promise.all([
    oldest?.section_subject_id
      ? db
          .from("section_subjects")
          .select("subjects(name), sections(name, grade_levels(name))")
          .eq("id", oldest.section_subject_id)
          .maybeSingle()
          .then(rows)
      : null,
    missing.length === 1 ? db.rpc("members_with_role", { p_role: "teacher" }).then(rows) : [],
  ]);

  const attention: AttentionItem[] = [];
  if (seesGrades && waiting.grade_sheets > 0) {
    const n = waiting.grade_sheets;
    attention.push({
      icon: <GraduationCap />,
      title: `${number(n)} grade ${n === 1 ? "sheet" : "sheets"} to approve`,
      detail: approves
        ? sheet
          ? `Oldest: ${sheet.sections?.grade_levels?.name ?? ""} ${sheet.sections?.name ?? ""} ${sheet.subjects?.name ?? ""}`
          : undefined
        : "With the Principal",
      href: "/grades",
      action: approves ? "Review" : "View",
    });
  }
  if (missing.length > 0 && (recorded || missing.length < sections)) {
    const one = missing.length === 1 ? missing[0] : undefined;
    const names = missing.slice(0, 3).map((m) => m.class);
    attention.push({
      icon: <CalendarX />,
      title: one
        ? `${one.class} has no attendance today`
        : `${missing.length} classes have no attendance today`,
      detail: one
        ? `Class teacher: ${teachers.find((t) => t.user_id === one.teacher_id)?.display_name ?? "not assigned"}`
        : `${names.join(", ")}${missing.length > names.length ? ` and ${missing.length - names.length} more` : ""}`,
      href: one ? `/attendance?class=${one.section_id}` : "/attendance",
      action: "Open",
    });
  }
  if (seesMoney && waiting.payments > 0) {
    attention.push({
      icon: <Clock />,
      title: `${number(waiting.payments)} ${waiting.payments === 1 ? "payment" : "payments"} waiting for a check`,
      detail: editsMoney ? "Balances change once you confirm them" : "With the Finance Admin",
      href: "/payments",
      action: editsMoney ? "Check" : "View",
    });
  }
  if (owing > 0) {
    attention.push({
      icon: <Wallet />,
      title: `${number(owing)} ${owing === 1 ? "student owes" : "students owe"} fees`,
      detail: "Largest balances first",
      href: "/fees",
      action: "Open",
    });
  }

  return (
    <>
      <div
        className={
          seesMoney
            ? "grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4"
            : "grid grid-cols-2 gap-3 md:gap-4"
        }
      >
        <Stat
          icon={<Users />}
          label="Students"
          value={number(students)}
          detail={`${sections} classes${first && last && first !== last ? `, ${first} to ${last}` : ""}`}
          href="/students"
        />
        {seesAttendance ? (
          <Stat
            icon={<CalendarCheck />}
            label="Attendance today"
            value={recorded ? `${recorded.rate.toFixed(1)}%` : "-"}
            detail={
              recorded
                ? `${sections - missing.length} of ${sections} classes recorded`
                : "Nothing recorded yet"
            }
            href="/attendance"
          />
        ) : (
          <Stat
            icon={<Clock />}
            label="Payments to check"
            value={number(waiting.payments)}
            detail="Mobile money and bank transfers"
            href="/payments"
          />
        )}
        {fees.map((f) => {
          const currency = f.currency ?? "USD";
          const collected = f.collected_minor ?? 0;
          const left = f.outstanding_minor ?? 0;
          return (
            <Stat
              key={currency}
              icon={<Wallet />}
              label={currency === "USD" ? "Fees, US dollars" : "Fees, Liberian dollars"}
              value={whole(collected, currency)}
              progress={collected + left > 0 ? (collected / (collected + left)) * 100 : undefined}
              detail={`${whole(left, currency)} still to collect`}
              href="/fees"
            />
          );
        })}
      </div>
      <div className="grid gap-4 md:gap-5 lg:grid-cols-[1.6fr_1fr]">
        {seesAttendance ? (
          <RateLine
            id="attendance-chart"
            title="Attendance, last 10 school days"
            unit="Attendance"
            empty="The chart appears once two days are recorded."
            points={days.slice(-10).map((d) => ({
              label: shortDay(d.day),
              value: d.rate,
              text: `${d.rate.toFixed(1)}%`,
            }))}
          />
        ) : (
          <FeesByMonth db={db} today={today} currency={fees[0]?.currency ?? "USD"} />
        )}
        <AttentionList
          id="attention"
          title={approves || editsMoney ? "Waiting for you" : "Needs attention"}
          items={attention}
          className="max-lg:order-first"
        />
      </div>
      <div className="grid gap-4 md:gap-5 lg:grid-cols-3">
        <ShareList
          id="levels"
          title="Students by level"
          rows={levelRows(levels.map((l) => ({ name: l.name ?? "", students: l.students ?? 0 })))}
          empty="No students placed yet."
        />
        {has(["super_admin"]) ? <LastChanges db={db} /> : <Events db={db} today={today} />}
        {has(["super_admin"]) ? (
          <div className="flex flex-col gap-4 md:gap-5">
            <Events db={db} today={today} limit={2} />
            <StaffAccounts db={db} />
          </div>
        ) : (
          <News db={db} />
        )}
      </div>
    </>
  );
}

async function FeesByMonth({
  db,
  today,
  currency,
}: {
  db: SchoolDb;
  today: string;
  currency: string;
}) {
  const [year = 0, month = 1] = today.split("-").map(Number);
  const months = Array.from({ length: 6 }, (_, i) =>
    new Date(Date.UTC(year, month - 6 + i, 1)).toISOString().slice(0, 7),
  );
  const paid = rows(await db.rpc("fees_by_month", { p_since: `${months[0] ?? ""}-01` }));
  return (
    <BarSeries
      id="fees-chart"
      title="Fees collected by month"
      caption={`Last 6 months, in ${currency}`}
      unit="Collected"
      bars={months.map((m) => {
        const minor =
          paid.find((p) => p.month === m && p.currency === currency)?.collected_minor ?? 0;
        return {
          label: monthName(`${m}-01`),
          value: minor / 100,
          text: money(minor, currency),
        };
      })}
    />
  );
}

async function LastChanges({ db }: { db: SchoolDb }) {
  const [{ entries }, { timezone }] = await Promise.all([
    loadActivity(db, { limit: 5 }),
    getSettings(),
  ]);
  return (
    <Panel id="activity" title="Recent activity" link={{ href: "/activity", label: "See all" }}>
      <RecentActivity entries={entries} timezone={timezone} />
    </Panel>
  );
}

async function StaffAccounts({ db }: { db: SchoolDb }) {
  const members = await selectAll((from, to) =>
    db
      .from("memberships")
      .select("role")
      .eq("status", "active")
      .order("user_id")
      .order("role")
      .range(from, to),
  );
  const roles = (["super_admin", "principal", "registrar", "teacher", "bursar"] as const).map(
    (role) => ({
      label: ROLE_LABEL.highschool[role],
      count: members.filter((m) => m.role === role).length,
    }),
  );
  return (
    <Panel id="staff" title="Staff accounts" link={{ href: "/settings", label: "Manage" }}>
      <ul className="-my-2 flex flex-col divide-y divide-border-subtle">
        {roles.map((r) => (
          <li key={r.label} className="flex justify-between gap-3 py-2.5">
            <span>{r.label}</span>
            <span className="font-semibold tabular-nums">{r.count}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

async function Events({ db, today, limit = 4 }: { db: SchoolDb; today: string; limit?: number }) {
  const events = rows(
    await db
      .from("calendar_events")
      .select("id, title, starts_on, ends_on, starts_at, note")
      .gte("ends_on", today)
      .order("starts_on")
      .order("starts_at", { nullsFirst: true })
      .order("id")
      .limit(limit),
  );
  return (
    <ComingUp
      id="coming-up"
      link={{ href: "/calendar", label: "Calendar" }}
      events={events.map((e) => ({
        id: e.id,
        title: e.title,
        day: dayNumber(e.starts_on),
        month: monthName(e.starts_on),
        detail: eventDetail(e, today),
      }))}
    />
  );
}

async function News({ db }: { db: SchoolDb }) {
  const items = rows(
    await db
      .from("announcements")
      .select("id, title, body, published_at")
      .not("published_at", "is", null)
      .lte("published_at", new Date().toISOString())
      .order("published_at", { ascending: false })
      .limit(3),
  );
  return (
    <Panel id="news" title="Announcements" link={{ href: "/announcements", label: "See all" }}>
      {items.length === 0 ? (
        <p className="text-sm text-muted">No announcements yet.</p>
      ) : (
        <ul className="-my-3 flex flex-col divide-y divide-border-subtle">
          {items.map((a) => (
            <li key={a.id} className="flex flex-col gap-0.5 py-3">
              <span className="font-semibold text-ink">{a.title}</span>
              <span className="line-clamp-2 text-sm text-ink-soft">{a.body}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

async function TeacherHome({
  db,
  member,
  term,
  today,
}: Props & { term: TermRow | null; today: string }) {
  if (!term) return <p className="text-muted">The school has no current term yet.</p>;
  const [subjects, sheets, periods, slots, holidays, missing] = await Promise.all([
    db
      .from("section_subjects")
      .select(
        "id, section_id, subjects(name), sections!inner(name, academic_year_id, homeroom_teacher_id, grade_levels(name, sort_order), student_placements(count))",
      )
      .eq("teacher_id", member.userId)
      .eq("sections.academic_year_id", term.academic_year_id)
      .then(rows),
    db
      .from("grade_sheets")
      .select("section_subject_id, marking_period_id, status, sent_back_reason")
      .eq("term_id", term.id)
      .eq("teacher_id", member.userId)
      .then(rows),
    db.from("marking_periods").select("id, name").eq("term_id", term.id).order("number").then(rows),
    db
      .from("timetable_slots")
      .select("weekday, room, section_subject_id, school_periods(starts_at, ends_at)")
      .eq("teacher_id", member.userId)
      .eq("academic_year_id", term.academic_year_id)
      .then(rows),
    db
      .from("calendar_events")
      .select("starts_on, ends_on")
      .eq("kind", "holiday")
      .gte("ends_on", today)
      .lte("starts_on", addDays(today, 21))
      .then(rows),
    db.rpc("classes_without_attendance", { p_day: today }).then(rows),
  ]);
  subjects.sort(
    (a, b) =>
      (a.sections.grade_levels?.sort_order ?? 0) - (b.sections.grade_levels?.sort_order ?? 0) ||
      a.sections.name.localeCompare(b.sections.name) ||
      (a.subjects?.name ?? "").localeCompare(b.subjects?.name ?? ""),
  );
  const byId = new Map(
    subjects.map((s) => [
      s.id,
      {
        class: `${s.sections.grade_levels?.name ?? ""} ${s.sections.name}`,
        subject: s.subjects?.name ?? "",
      },
    ]),
  );
  // The period in progress: the first one with a sheet that is not published yet.
  const period = periods.find((p) =>
    sheets.some((s) => s.marking_period_id === p.id && s.status !== "locked"),
  );
  const current = sheets.filter((s) => s.marking_period_id === period?.id);
  const left = current.filter((s) => s.status === "draft" || s.status === "not started");
  const sizes = new Map(
    subjects.map((s) => [s.section_id, s.sections.student_placements[0]?.count ?? 0]),
  );
  const students = [...sizes.values()].reduce((sum, n) => sum + n, 0);
  const day = nextLessonDay(today, new Set(slots.map((s) => s.weekday)), holidays);
  const lessons = slots
    .filter((s) => day && s.weekday === isoWeekday(day))
    .sort((a, b) =>
      (a.school_periods?.starts_at ?? "").localeCompare(b.school_periods?.starts_at ?? ""),
    );

  const attention: AttentionItem[] = [];
  for (const s of sheets.filter((x) => x.sent_back_reason)) {
    const c = byId.get(s.section_subject_id ?? "");
    attention.push({
      icon: <Undo2 />,
      title: `${c?.class ?? ""} ${c?.subject ?? ""} was sent back`,
      detail: s.sent_back_reason ?? undefined,
      href: `/grades/subject/${s.section_subject_id ?? ""}?period=${s.marking_period_id ?? ""}`,
      action: "Open",
    });
  }
  for (const m of missing.filter((x) => x.teacher_id === member.userId)) {
    attention.push({
      icon: <CalendarX />,
      title: `${m.class} has no attendance today`,
      detail: "Your homeroom class",
      href: `/attendance?class=${m.section_id}`,
      action: "Take it",
    });
  }
  const unfinished = left.filter((s) => !s.sent_back_reason).length;
  if (period && unfinished > 0) {
    attention.push({
      icon: <GraduationCap />,
      title: `${unfinished} grade ${unfinished === 1 ? "sheet" : "sheets"} to finish`,
      detail: period.name,
      href: "/grades",
      action: "Open",
    });
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-3">
        <Stat
          icon={<Users />}
          label="My students"
          value={number(students)}
          detail={`${sizes.size} ${sizes.size === 1 ? "class" : "classes"}`}
        />
        <Stat
          icon={<GraduationCap />}
          label="Grade sheets sent"
          value={`${current.length - left.length} of ${current.length}`}
          progress={current.length ? ((current.length - left.length) / current.length) * 100 : 0}
          detail={period?.name ?? "Every period is published"}
          href="/grades"
        />
        <Stat
          icon={<Clock />}
          label={day === today ? "Lessons today" : "Lessons"}
          value={lessons.length}
          detail={
            lessons[0]?.school_periods
              ? `${day === today ? "" : `${weekdayName(day ?? today)}, `}from ${clock(lessons[0].school_periods.starts_at)}`
              : "No timetable yet"
          }
          className="max-xl:col-span-2"
        />
      </div>
      <div className="grid gap-4 md:gap-5 lg:grid-cols-[1.6fr_1fr]">
        <Panel
          id="lessons"
          title={day && day !== today ? `${weekdayName(day)}'s lessons` : "Today's lessons"}
          caption={day && day !== today ? shortDay(day) : undefined}
        >
          {lessons.length === 0 ? (
            <p className="text-sm text-muted">No lessons in the timetable yet.</p>
          ) : (
            <ul className="-my-2.5 flex flex-col divide-y divide-border-subtle">
              {lessons.map((l) => {
                const c = byId.get(l.section_subject_id);
                return (
                  <li key={l.school_periods?.starts_at} className="flex items-center gap-4 py-2.5">
                    <span className="w-20 shrink-0 text-sm font-semibold text-primary tabular-nums">
                      {clock(l.school_periods?.starts_at ?? "")}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold text-ink">{c?.class}</span> {c?.subject}
                    </span>
                    <span className="shrink-0 text-sm text-muted">{l.room}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
        <AttentionList
          id="attention"
          title="Waiting for you"
          items={attention}
          className="max-lg:order-first"
        />
      </div>
      <Panel
        id="classes"
        title="My classes"
        caption={period ? `Grade sheets for ${period.name}` : undefined}
      >
        {subjects.length === 0 ? (
          <p className="text-sm text-muted">You have no classes this year.</p>
        ) : (
          <ul className="grid gap-x-8 sm:grid-cols-2">
            {subjects.map((s) => {
              const c = byId.get(s.id);
              const sheet = current.find((x) => x.section_subject_id === s.id);
              return (
                <li
                  key={s.id}
                  className="flex items-center justify-between gap-3 border-t border-border-subtle"
                >
                  <Link
                    href={`/grades/subject/${s.id}`}
                    className="inline-flex min-h-11 min-w-0 items-center font-semibold text-primary hover:underline"
                  >
                    {c?.class}, {c?.subject}
                  </Link>
                  {sheet?.status ? (
                    <StatusBadge status={sheet.sent_back_reason ? "sent_back" : sheet.status} />
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </>
  );
}
