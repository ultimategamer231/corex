import { personName, todayIso } from "@corex/product/format";
import { Alert } from "@corex/ui/components/alert";
import { Button } from "@corex/ui/components/button";
import { CardList, CardListItem } from "@corex/ui/components/card-list";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Initials } from "@corex/ui/components/initials";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { cn } from "@corex/ui/lib/utils";
import { CalendarCheck } from "lucide-react";
import Link from "next/link";
import { PendingSheets } from "@/components/pending";
import { ClassList, CorrectMark, MarkTiles, RegisterForm } from "@/components/register";
import { StatusBadge } from "@/components/status-badge";
import { attendanceRate, countMarks, type MarkCounts, total } from "@/lib/attendance";
import { type ClassOption, classOptions } from "@/lib/classes";
import { longDay } from "@/lib/home";
import { getSettings } from "@/lib/org";
import { LOW_ATTENDANCE } from "@/lib/people";
import { currentTerm, rows } from "@/lib/queries";
import { GRADES_OFFICE, REGISTRAR } from "@/lib/roles";
import { memberHas, type Session } from "@/lib/session";
import type { SchoolDb } from "@/lib/supabase";

type Props = Session & { params: { class?: string; date?: string } };

/**
 * High School attendance: a class teacher's register for the day, and for the office every
 * class of the day first. The Principal looks; the Registrar and the Admin also correct.
 */
export async function HighSchoolAttendance({ supabase, member, params }: Props) {
  const settings = await getSettings();
  const today = todayIso(settings.timezone);
  const day =
    params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) && params.date <= today
      ? params.date
      : today;
  const term = await currentTerm(supabase);
  if (!term) return <PageHeader title="Attendance" description="Set a current term first." />;
  const office = memberHas(member, GRADES_OFFICE);
  const all = await classOptions(supabase, term.academic_year_id);
  const classes = office ? all : all.filter((c) => c.teacherId === member.userId);
  const selected =
    classes.find((c) => c.id === params.class) ??
    (!office && classes.length === 1 ? classes[0] : undefined);
  return (
    <>
      <PageHeader
        title="Attendance"
        description={
          selected
            ? `${selected.label}, ${longDay(day)}, ${selected.students} students`
            : longDay(day)
        }
      />
      {classes.length === 0 ? (
        <EmptyState
          icon={<CalendarCheck />}
          title="No class of your own"
          description="Attendance is taken by the class teacher. You are not the class teacher of a class this year."
        />
      ) : (
        <>
          <form
            className="mb-5 flex flex-wrap items-end gap-3"
            aria-label="Choose a class and date"
          >
            {office || classes.length > 1 ? (
              <div className="flex min-w-40 flex-1 flex-col gap-1.5 sm:max-w-60">
                <Label htmlFor="class">Class</Label>
                <Select id="class" name="class" defaultValue={selected?.id ?? ""}>
                  <option value="">{office ? "All classes" : "Choose a class"}</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </Select>
              </div>
            ) : null}
            <div className="flex min-w-36 flex-1 flex-col gap-1.5 sm:max-w-44">
              <Label htmlFor="date">Date</Label>
              <Input id="date" name="date" type="date" max={today} defaultValue={day} />
            </div>
            <Button type="submit" variant="secondary">
              Open
            </Button>
          </form>
          {selected ? (
            <Register
              key={`${selected.id} ${day}`}
              db={supabase}
              option={selected}
              day={day}
              office={office}
              takes={!office || memberHas(member, REGISTRAR)}
              corrects={memberHas(member, REGISTRAR)}
            />
          ) : office ? (
            <DayOverview db={supabase} day={day} />
          ) : (
            <p className="text-muted">Choose one of your classes.</p>
          )}
        </>
      )}
    </>
  );
}

async function Register({
  db,
  option,
  day,
  office,
  takes,
  corrects,
}: {
  db: SchoolDb;
  option: ClassOption;
  day: string;
  office: boolean;
  takes: boolean;
  corrects: boolean;
}) {
  const [placed, saved] = await Promise.all([
    db
      .from("student_placements")
      .select("student_id, students(first_name, middle_name, last_name)")
      .eq("section_id", option.id)
      .then(rows),
    db
      .from("attendance")
      .select("id, student_id, status")
      .eq("class_ref_type", "section")
      .eq("class_ref_id", option.id)
      .eq("date", day)
      .then(rows),
  ]);
  const markOf = new Map(saved.map((r) => [r.student_id, r]));
  const students = placed
    .map((p) => ({
      id: p.student_id,
      name: p.students ? personName(p.students) : "",
      sort: `${p.students?.last_name ?? ""} ${p.students?.first_name ?? ""}`,
    }))
    .sort((a, b) => a.sort.localeCompare(b.sort) || a.id.localeCompare(b.id));
  if (students.length === 0)
    return <p className="text-muted">No students are placed in this class yet.</p>;
  const counts = countMarks(saved.map((r) => r.status));
  const open = students.filter((s) => !markOf.has(s.id));
  const done = students.filter((s) => markOf.has(s.id));
  return (
    <div className="flex flex-col gap-5">
      {takes ? (
        <>
          <PendingSheets table="attendance" label="Attendance waiting to sync" />
          {/* Stays after saving, so the message remains visible. */}
          <RegisterForm
            classId={option.id}
            day={day}
            recorded={counts}
            students={open.map((s) => ({ id: s.id, name: s.name, recordId: crypto.randomUUID() }))}
          />
        </>
      ) : (
        <MarkTiles counts={counts} />
      )}
      {done.length === 0 && !takes ? (
        <Alert tone="info">Attendance has not been taken for this class on this day.</Alert>
      ) : null}
      {done.length > 0 ? (
        <section aria-label="Recorded attendance" className="flex flex-col gap-3">
          <div>
            <h2 className="text-lg font-bold">Recorded</h2>
            {takes && !corrects ? (
              <p className="text-sm text-muted">Something wrong? The Registrar can correct it.</p>
            ) : null}
          </div>
          <ClassList>
            {done.map((s) => {
              const mark = markOf.get(s.id);
              return (
                <li
                  key={s.id}
                  className="flex min-h-14 break-inside-avoid items-center justify-between gap-3 border-b border-border-subtle py-1.5"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <Initials name={s.name} className="max-md:hidden" />
                    {office ? (
                      <Link
                        href={`/students/${s.id}?tab=attendance`}
                        className="inline-flex min-h-11 min-w-11 items-center font-semibold hover:underline"
                      >
                        {s.name}
                      </Link>
                    ) : (
                      <span className="font-semibold">{s.name}</span>
                    )}
                  </span>
                  <span className="flex shrink-0 items-center gap-2.5">
                    <StatusBadge status={mark?.status ?? ""} />
                    {corrects && mark ? (
                      <CorrectMark id={mark.id} name={s.name} status={mark.status} />
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ClassList>
        </section>
      ) : null}
    </div>
  );
}

const rateText = (rate: number | null) => (rate === null ? "-" : `${rate.toFixed(0)}%`);

/** Every class on one day: how many came, and which class has no attendance yet. */
async function DayOverview({ db, day }: { db: SchoolDb; day: string }) {
  const [classes, missing, staff] = await Promise.all([
    db.rpc("attendance_by_class", { p_day: day }).then(rows),
    db.rpc("classes_without_attendance", { p_day: day }).then(rows),
    db.rpc("staff_directory").then(rows),
  ]);
  const names = new Map(staff.map((s) => [s.user_id, s.display_name]));
  const absent = new Set(missing.map((m) => m.section_id));
  const list = classes.map((c) => {
    const counts: MarkCounts = {
      present: c.present,
      late: c.late,
      absent: c.absent,
      excused: c.excused,
    };
    return {
      id: c.section_id,
      label: c.class,
      teacher: names.get(c.teacher_id ?? "") ?? "No class teacher",
      counts,
      rate: attendanceRate(counts),
      taken: total(counts) > 0,
      missing: absent.has(c.section_id),
      href: `/attendance?class=${c.section_id}&date=${day}`,
    };
  });
  const sum = countMarks([]);
  for (const c of list)
    for (const m of Object.keys(sum) as (keyof MarkCounts)[]) sum[m] += c.counts[m];
  if (list.length === 0) return <p className="text-muted">This day is outside the school year.</p>;
  if (total(sum) === 0 && missing.length === 0)
    return (
      <EmptyState
        icon={<CalendarCheck />}
        title="No school on this day"
        description="It is a weekend or a holiday in the calendar. Choose another date."
      />
    );
  const rate = (c: (typeof list)[number]) => (
    <span
      className={cn(
        "font-semibold tabular-nums",
        c.rate !== null && c.rate < LOW_ATTENDANCE && "text-warning",
      )}
    >
      {rateText(c.rate)}
    </span>
  );
  return (
    <div className="flex flex-col gap-5">
      <MarkTiles counts={sum} />
      <p className="text-[15px]">
        <strong>{rateText(attendanceRate(sum))}</strong> of the marked students came.{" "}
        {missing.length === 0
          ? "Every class has taken attendance."
          : `${missing.length} of ${list.length} classes ${missing.length === 1 ? "has" : "have"} no attendance yet.`}
      </p>
      <CardList label="Classes">
        {list.map((c) => (
          <CardListItem
            key={c.id}
            title={
              <Link
                href={c.href}
                className="inline-flex min-h-11 min-w-11 items-center font-semibold text-primary"
              >
                {c.label}
              </Link>
            }
            badge={
              c.taken ? (
                rate(c)
              ) : c.missing ? (
                <StatusBadge status="waiting" label="Not taken" />
              ) : (
                "-"
              )
            }
          >
            {c.taken ? (
              <span>
                {c.counts.absent} absent, {c.counts.late} late, {c.counts.excused} excused
              </span>
            ) : null}
            <span>{c.teacher}</span>
          </CardListItem>
        ))}
      </CardList>
      <TableScroll label="Classes" className="hidden md:block">
        <Table>
          <thead>
            <tr>
              <Th>Class</Th>
              <Th>Class teacher</Th>
              <Th className="text-right">Present</Th>
              <Th className="text-right">Late</Th>
              <Th className="text-right">Absent</Th>
              <Th className="text-right">Excused</Th>
              <Th className="text-right">Came</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {list.map((c) => (
              <tr key={c.id}>
                <Td>
                  <Link
                    href={c.href}
                    className="inline-flex min-h-11 min-w-11 items-center font-semibold text-primary hover:underline"
                  >
                    {c.label}
                  </Link>
                </Td>
                <Td>{c.teacher}</Td>
                {(["present", "late", "absent", "excused"] as const).map((m) => (
                  <Td key={m} className="text-right tabular-nums">
                    {c.taken ? c.counts[m] : "-"}
                  </Td>
                ))}
                <Td className="text-right">{rate(c)}</Td>
                <Td>
                  {c.taken ? (
                    <StatusBadge status="present" label="Taken" />
                  ) : c.missing ? (
                    <StatusBadge status="waiting" label="Not taken" />
                  ) : (
                    "-"
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </TableScroll>
    </div>
  );
}
