import { personName, todayIso } from "@corex/product/format";
import { Button, buttonVariants } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Label } from "@corex/ui/components/label";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import { TabLinks } from "@corex/ui/components/tab-links";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { cn } from "@corex/ui/lib/utils";
import { CalendarClock, CircleCheck, Pencil } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { type ClassOption, classOptions } from "@/lib/classes";
import { requireEdition } from "@/lib/edition";
import { familyStudents } from "@/lib/highschool";
import { clock, isoWeekday } from "@/lib/home";
import { getSettings } from "@/lib/org";
import { currentTerm, rows } from "@/lib/queries";
import { GRADES_OFFICE, REGISTRAR } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import type { SchoolDb } from "@/lib/supabase";
import { type Lesson, lessonAt, type LessonTime, schoolDays } from "@/lib/timetable";
import { LessonDialog, PrintButton } from "./lesson-dialog";

export const metadata: Metadata = { title: "Timetable" };

type Props = {
  /** `show` is `class:<id>` or `teacher:<id>`; families choose a child instead. */
  searchParams: Promise<{ show?: string; student?: string; edit?: string }>;
};

/** The week of a class or a teacher. Typed in by the school; it does not write itself. */
export default async function TimetablePage({ searchParams }: Props) {
  requireEdition("highschool");
  const { supabase, member } = await requireRoles([
    ...GRADES_OFFICE,
    "teacher",
    "student",
    "parent",
  ]);
  const params = await searchParams;
  const term = await currentTerm(supabase);
  if (!term) return <PageHeader title="Timetable" description="Set a current term first." />;
  const year = term.academic_year_id;
  const [classes, times] = await Promise.all([
    classOptions(supabase, year),
    supabase
      .from("school_periods")
      .select("id, name, starts_at, ends_at, is_break")
      .order("starts_at")
      .then(rows),
  ]);
  const office = memberHas(member, GRADES_OFFICE);
  const edits = memberHas(member, REGISTRAR);

  if (!office && !memberHas(member, ["teacher"]))
    return (
      <FamilyWeek
        db={supabase}
        family={await familyStudents(supabase, member)}
        chosen={params.student}
        year={year}
        classes={classes}
        times={times}
      />
    );

  const teachers = office
    ? (await supabase.rpc("staff_directory").then(rows))
        .filter((s) => s.roles.includes("teacher"))
        .map((s) => ({ id: s.user_id, name: s.display_name }))
    : [{ id: member.userId, name: "My lessons" }];
  const [kind, id] = (params.show ?? "").split(":");
  const teacher =
    kind === "teacher"
      ? teachers.find((t) => t.id === id)
      : office || kind === "class"
        ? undefined
        : teachers[0];
  const section = teacher ? undefined : (classes.find((c) => c.id === id) ?? classes[0]);
  const show = teacher ? `teacher:${teacher.id}` : `class:${section?.id ?? ""}`;
  const editing = edits && section !== undefined && params.edit === "yes" && times.length > 0;
  const staff = new Map(office ? teachers.map((t) => [t.id, t.name]) : []);
  const [lessons, subjects] = await Promise.all([
    week(supabase, year, { section: section?.id, teacher: teacher?.id }),
    editing
      ? supabase
          .from("section_subjects")
          .select("id, teacher_id, subjects(name)")
          .eq("section_id", section.id)
          .then(rows)
      : [],
  ]);
  const choices = subjects
    .map((s) => ({
      id: s.id,
      label: `${s.subjects?.name ?? ""}, ${staff.get(s.teacher_id ?? "") ?? "no teacher"}`,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const classTeacher = section?.teacherId ? staff.get(section.teacherId) : undefined;
  return (
    <>
      <PageHeader
        title="Timetable"
        description={
          teacher
            ? office
              ? teacher.name
              : "Your lessons this week"
            : `${section?.label ?? ""}${classTeacher ? `, class teacher ${classTeacher}` : ""}`
        }
        actions={
          <span className="flex flex-wrap gap-2 print:hidden">
            {edits && !editing ? (
              <Link href="/timetable/times" className={buttonVariants({ variant: "secondary" })}>
                Lesson times
              </Link>
            ) : null}
            {!editing ? <PrintButton /> : null}
            {editing ? (
              <Link
                href={`/timetable?show=${show}`}
                className={buttonVariants({ variant: "primary" })}
              >
                Done
              </Link>
            ) : edits && section && times.length > 0 ? (
              <Link
                href={`/timetable?show=${show}&edit=yes`}
                className={buttonVariants({ variant: "primary" })}
              >
                <Pencil aria-hidden="true" />
                Change
              </Link>
            ) : null}
          </span>
        }
      />
      <form
        className="mb-5 flex flex-wrap items-end gap-3 print:hidden"
        aria-label="Choose a class or teacher"
      >
        <div className="flex min-w-48 flex-1 flex-col gap-1.5 sm:max-w-72">
          <Label htmlFor="show">{office ? "Class or teacher" : "Class"}</Label>
          <Select id="show" name="show" defaultValue={show}>
            {office ? null : <option value={`teacher:${member.userId}`}>My lessons</option>}
            <optgroup label="Classes">
              {classes.map((c) => (
                <option key={c.id} value={`class:${c.id}`}>
                  {c.label}
                </option>
              ))}
            </optgroup>
            {office ? (
              <optgroup label="Teachers">
                {teachers.map((t) => (
                  <option key={t.id} value={`teacher:${t.id}`}>
                    {t.name}
                  </option>
                ))}
              </optgroup>
            ) : null}
          </Select>
        </div>
        {editing ? <input type="hidden" name="edit" value="yes" /> : null}
        <Button type="submit" variant="secondary">
          Show
        </Button>
      </form>
      <Week
        lessons={lessons}
        times={times}
        by={teacher ? "teacher" : "class"}
        edit={editing ? choices : undefined}
        canSetUp={edits}
      />
    </>
  );
}

async function week(
  db: SchoolDb,
  year: string,
  of: { section?: string; teacher?: string },
): Promise<Lesson[]> {
  if (!of.section && !of.teacher) return [];
  return db
    .rpc("timetable", {
      p_year: year,
      ...(of.section ? { p_section: of.section } : {}),
      ...(of.teacher ? { p_teacher: of.teacher } : {}),
    })
    .then(rows);
}

async function FamilyWeek({
  db,
  family,
  chosen,
  year,
  classes,
  times,
}: {
  db: SchoolDb;
  family: Awaited<ReturnType<typeof familyStudents>>;
  chosen?: string;
  year: string;
  classes: ClassOption[];
  times: LessonTime[];
}) {
  const child = family.find((c) => c.id === chosen) ?? family[0];
  const placement = child
    ? await db
        .from("student_placements")
        .select("section_id, sections!inner(academic_year_id)")
        .eq("student_id", child.id)
        .eq("sections.academic_year_id", year)
        .limit(1)
        .maybeSingle()
        .then(rows)
    : null;
  const lessons = await week(db, year, { section: placement?.section_id });
  const label = classes.find((c) => c.id === placement?.section_id)?.label;
  return (
    <>
      <PageHeader
        title="Timetable"
        description={[child ? personName(child) : null, label].filter(Boolean).join(", ")}
        actions={
          <span className="print:hidden">
            <PrintButton />
          </span>
        }
      />
      {family.length > 1 ? (
        <TabLinks
          label="Children"
          className="mb-5 print:hidden"
          tabs={family.map((c) => ({
            href: `/timetable?student=${c.id}`,
            label: c.first_name,
            active: c.id === child?.id,
          }))}
        />
      ) : null}
      <Week lessons={lessons} times={times} by="class" />
    </>
  );
}

async function Week({
  lessons,
  times: all,
  by,
  edit,
  canSetUp = false,
}: {
  lessons: Lesson[];
  times: LessonTime[];
  /** Whose week it is: a class shows teachers, a teacher shows classes. */
  by: "class" | "teacher";
  /** The class's subjects while changing it. */
  edit?: { id: string; label: string }[];
  canSetUp?: boolean;
}) {
  // Young children go home earlier: no empty rows after their last lesson.
  const last = all.findLastIndex((t) => lessons.some((l) => l.school_period_id === t.id));
  const times = edit || lessons.length === 0 ? all : all.slice(0, last + 1);
  if (times.length === 0 || (lessons.length === 0 && !edit))
    return (
      <EmptyState
        icon={<CalendarClock />}
        title={times.length === 0 ? "No lesson times yet" : "No lessons yet"}
        description={
          times.length === 0
            ? "Add the times of the lessons and breaks first."
            : "The Registrar adds the lessons."
        }
        action={
          canSetUp && times.length === 0 ? (
            <Link href="/timetable/times" className={buttonVariants({ variant: "primary" })}>
              Add lesson times
            </Link>
          ) : undefined
        }
      />
    );
  const { timezone } = await getSettings();
  const today = isoWeekday(todayIso(timezone));
  const days = schoolDays(lessons);
  const openDay = days.some((d) => d.day === today) ? today : 1;
  const breaks = times
    .filter((t) => t.is_break)
    .map((t) => `${t.name} is from ${clock(t.starts_at)} to ${clock(t.ends_at)}.`);
  const cell = (day: (typeof days)[number], t: LessonTime) => {
    const l = lessonAt(lessons, day.day, t.id);
    if (edit)
      return (
        <LessonDialog
          when={`${day.name}, ${clock(t.starts_at)}`}
          weekday={day.day}
          periodId={t.id}
          lesson={l}
          subjects={edit}
        />
      );
    return l ? (
      <>
        <span className="block font-semibold text-ink">{by === "class" ? l.subject : l.class}</span>
        <span className="block text-[13px] text-muted">
          {[by === "class" ? l.teacher : l.subject, l.room].filter(Boolean).join(", ")}
        </span>
      </>
    ) : null;
  };
  return (
    <div className="flex flex-col gap-4">
      <TableScroll label="Week" className="hidden md:block print:block">
        <Table>
          <thead>
            <tr>
              <Th>Time</Th>
              {days.map((d) => (
                <Th key={d.day} className={cn(d.day === today && "text-primary")}>
                  {d.name}
                  {d.day === today ? <span className="print:hidden">, today</span> : null}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {times.map((t) =>
              t.is_break ? (
                <tr key={t.id} className="bg-surface">
                  <Td className="py-1.5 text-sm text-muted">{clock(t.starts_at)}</Td>
                  <Td colSpan={days.length} className="py-1.5 text-sm text-muted">
                    {t.name}
                  </Td>
                </tr>
              ) : (
                <tr key={t.id}>
                  <Td className="font-semibold whitespace-nowrap">{clock(t.starts_at)}</Td>
                  {days.map((d) => (
                    <Td key={d.day} className={edit ? "min-w-36 p-1.5" : undefined}>
                      {cell(d, t)}
                    </Td>
                  ))}
                </tr>
              ),
            )}
          </tbody>
        </Table>
      </TableScroll>
      <div className="flex flex-col gap-2.5 md:hidden print:hidden">
        {days.map((d) => (
          <details
            key={d.day}
            open={d.day === openDay}
            className="rounded-xl border border-border bg-background px-4"
          >
            <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3 font-semibold">
              {d.name}
              <span className="text-sm font-normal text-muted">
                {d.day === today ? "Today, " : ""}
                {lessons.filter((l) => l.weekday === d.day).length} lessons
              </span>
            </summary>
            <ul className="divide-y divide-border-subtle border-t border-border-subtle pb-1">
              {times
                .filter((t) => t.is_break || edit || lessonAt(lessons, d.day, t.id))
                .map((t) => (
                  <li key={t.id} className="flex items-center gap-4 py-2">
                    <span
                      className={cn(
                        "w-[4.5rem] shrink-0 text-sm whitespace-nowrap tabular-nums",
                        t.is_break ? "text-muted" : "font-semibold text-primary",
                      )}
                    >
                      {clock(t.starts_at)}
                    </span>
                    <span className={cn("min-w-0 flex-1", t.is_break && "text-sm text-muted")}>
                      {t.is_break ? t.name : cell(d, t)}
                    </span>
                  </li>
                ))}
            </ul>
          </details>
        ))}
      </div>
      <p className="flex items-start gap-2 text-[15px] text-ink-soft print:hidden">
        <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
        <span>
          {edit
            ? "A class or a teacher cannot be in two places at once: the system refuses it and says why."
            : "No teacher is in two classes at the same time."}{" "}
          {breaks.join(" ")}
        </span>
      </p>
    </div>
  );
}
