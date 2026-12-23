import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { CardList, CardListItem } from "@corex/ui/components/card-list";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import type { CurrentMember } from "@corex/core/auth";
import { GraduationCap } from "lucide-react";
import Link from "next/link";
import { Section } from "@corex/product/components/section";
import { StatusBadge } from "@/components/status-badge";
import { formatScore } from "@/lib/averages";
import { classProgress, SHEET_LABEL, type SheetStatus, sheetStatus } from "@/lib/grade-check";
import { ChildSwitcher } from "@/components/child-switcher";
import { familyChildren, loadRemarks, loadTermReport } from "@/lib/highschool";
import { personName } from "@corex/product/format";
import { currentTerm, listTerms, rows, selectAll, termLabel } from "@/lib/queries";
import { GRADES_OFFICE } from "@/lib/roles";
import { getRules } from "@/lib/rules";
import { memberHas } from "@/lib/session";
import type { SchoolDb } from "@/lib/supabase";
import { ApproveSheets } from "./approve";

export type StaffGradesParams = {
  /** The sheet to approve that is open, as class subject and marking period. */
  sheet?: string;
  period?: string;
  /** `all` for the overview of every class, also for the approver. */
  view?: string;
  class?: string;
  /** What just happened to the sheet `of` in period `in`. */
  done?: string;
  of?: string;
  in?: string;
};

function RemarksLink() {
  return (
    <Link href="/grades/remarks" className={buttonVariants({ variant: "secondary" })}>
      Report card remarks
    </Link>
  );
}

/** Teachers: their subjects. The office: every class; who approves starts with what waits. */
export async function HighSchoolStaffGrades({
  db,
  member,
  params,
}: {
  db: SchoolDb;
  member: CurrentMember;
  params: StaffGradesParams;
}) {
  const office = memberHas(member, GRADES_OFFICE);
  const rules = await getRules();
  const approver = memberHas(member, rules.gradeApprovers);
  const term = await currentTerm(db);
  if (!term) return <PageHeader title="Grades" description="Set a current term first." />;
  let q = db
    .from("section_subjects")
    .select(
      "id, teacher_id, subjects(name), sections!inner(id, name, academic_year_id, grade_levels(name, sort_order))",
    )
    .eq("sections.academic_year_id", term.academic_year_id);
  if (!office) q = q.eq("teacher_id", member.userId);
  const [subjects, periods, sheets, staff, homeroom] = await Promise.all([
    q.then(rows),
    db
      .from("marking_periods")
      .select("id, number, name")
      .eq("term_id", term.id)
      .order("number")
      .then(rows),
    selectAll((from, to) => {
      const read = db
        .from("grade_sheets")
        .select("section_subject_id, marking_period_id, status, submitted_at, sent_back_reason")
        .eq("term_id", term.id);
      return (office ? read : read.eq("teacher_id", member.userId))
        .order("section_subject_id")
        .order("marking_period_id")
        .range(from, to);
    }),
    office ? db.rpc("staff_directory").then(rows) : [],
    office
      ? []
      : db
          .from("sections")
          .select("id")
          .eq("academic_year_id", term.academic_year_id)
          .eq("homeroom_teacher_id", member.userId)
          .then(rows),
  ]);
  const teacherName = new Map(staff.map((s) => [s.user_id, s.display_name]));
  const sheetOf = new Map(
    sheets.map((s) => [`${s.section_subject_id}|${s.marking_period_id}`, s] as const),
  );
  const list = subjects
    .sort(
      (a, b) =>
        (a.sections.grade_levels?.sort_order ?? 0) - (b.sections.grade_levels?.sort_order ?? 0) ||
        a.sections.name.localeCompare(b.sections.name) ||
        (a.subjects?.name ?? "").localeCompare(b.subjects?.name ?? ""),
    )
    .map((s) => ({
      id: s.id,
      classId: s.sections.id,
      class: `${s.sections.grade_levels?.name ?? ""} ${s.sections.name}`,
      subject: s.subjects?.name ?? "",
      teacher: teacherName.get(s.teacher_id ?? "") ?? "No teacher",
      sheets: periods.map((p) => {
        const sheet = sheetOf.get(`${s.id}|${p.id}`);
        return {
          period: p,
          status: sheetStatus(sheet?.status ?? null, sheet?.sent_back_reason),
          submittedAt: sheet?.submitted_at ?? null,
        };
      }),
    }));

  if (list.length === 0 || periods.length === 0)
    return (
      <>
        <PageHeader title="Grades" description={termLabel(term)} />
        <EmptyState
          icon={<GraduationCap />}
          title={list.length === 0 ? "No subjects" : "No marking periods yet"}
          description={
            list.length === 0
              ? "No subjects are assigned this year."
              : "The Registrar adds the periods of a semester under Classes."
          }
        />
      </>
    );

  if (!office)
    return (
      <>
        <PageHeader
          title="Grades"
          description={termLabel(term)}
          actions={homeroom.length > 0 ? <RemarksLink /> : null}
        />
        <SheetTable list={list} label="My grade sheets" />
      </>
    );

  const done = list.find((s) => s.id === params.of);
  const result = {
    approved: rules.principalApproves
      ? "is approved. Families can see the grades now."
      : "is approved. Publish it when it is ready.",
    published: "is published. Families can see the grades now.",
    back: `went back to ${done?.teacher ?? "the teacher"} with your reason.`,
  }[params.done ?? ""];
  const notice =
    done && result ? (
      <Alert tone={params.done === "back" ? "info" : "success"} className="mb-5">
        {done.class}, {done.subject} {result}
      </Alert>
    ) : null;

  const waiting = approver
    ? list.flatMap((s) =>
        s.sheets
          .filter((x) => x.status === "submitted" || x.status === "approved")
          .map((x) => ({ ...s, ...x })),
      )
    : [];
  if (waiting.length > 0 && params.view !== "all" && !params.class) {
    waiting.sort((a, b) => (a.submittedAt ?? "").localeCompare(b.submittedAt ?? ""));
    const open =
      waiting.find((w) => w.id === params.sheet && w.period.id === params.period) ?? waiting[0];
    return (
      <>
        <PageHeader
          title="Grades to approve"
          description={`${termLabel(term)}, ${waiting.length} ${waiting.length === 1 ? "sheet" : "sheets"}`}
          actions={
            <>
              <Link href="/grades?view=all" className={buttonVariants({ variant: "secondary" })}>
                All grade sheets
              </Link>
              {memberHas(member, ["principal"]) ? <RemarksLink /> : null}
            </>
          }
        />
        {notice}
        <ApproveSheets
          db={db}
          member={member}
          termId={term.id}
          waiting={waiting}
          open={open}
          chosen={params.sheet !== undefined && open?.id === params.sheet}
          publishes={rules.principalApproves}
        />
      </>
    );
  }

  const classes = [...new Map(list.map((s) => [s.classId, s.class]))];
  const chosen = classes.find(([id]) => id === params.class);
  return (
    <>
      <PageHeader
        title={chosen ? `Grades, ${chosen[1]}` : "Grades"}
        description={termLabel(term)}
        actions={
          chosen ? (
            <Link href="/grades?view=all" className={buttonVariants({ variant: "secondary" })}>
              All classes
            </Link>
          ) : (
            <>
              {memberHas(member, ["principal"]) ? <RemarksLink /> : null}
              {waiting.length > 0 ? (
                <Link href="/grades" className={buttonVariants({ variant: "primary" })}>
                  {waiting.length} to approve
                </Link>
              ) : null}
            </>
          )
        }
      />
      {notice}
      {chosen ? (
        <SheetTable
          list={list.filter((s) => s.classId === chosen[0])}
          label="Grade sheets"
          office
        />
      ) : (
        <ClassTable
          classes={classes.map(([id, name]) => ({
            id,
            name,
            periods: periods.map((p) => ({
              id: p.id,
              ...classProgress(
                list
                  .filter((s) => s.classId === id)
                  .flatMap((s) => s.sheets.filter((x) => x.period.id === p.id))
                  .map((x) => x.status),
              ),
            })),
          }))}
          periods={periods}
        />
      )}
    </>
  );
}

type Sheet = {
  id: string;
  class: string;
  subject: string;
  teacher: string;
  sheets: { period: { id: string; name: string }; status: SheetStatus }[];
};

const SheetBadge = ({ status }: { status: SheetStatus }) => (
  <StatusBadge status={status} label={SHEET_LABEL[status]} />
);

/** The period being worked on: the first one that is not published. */
const current = (s: Sheet) =>
  s.sheets.find((x) => x.status !== "locked") ?? s.sheets[s.sheets.length - 1];

/** Class subjects with the state of each period; on phones only the current period. */
function SheetTable({
  list,
  label,
  office = false,
}: {
  list: Sheet[];
  label: string;
  office?: boolean;
}) {
  const name = (s: Sheet) => (office ? s.subject : `${s.class}, ${s.subject}`);
  return (
    <>
      <CardList label={label}>
        {list.map((s) => {
          const now = current(s);
          return (
            <CardListItem
              key={s.id}
              title={
                <Link
                  href={`/grades/subject/${s.id}`}
                  className="inline-flex min-h-11 min-w-11 items-center font-semibold text-primary"
                >
                  {name(s)}
                </Link>
              }
              badge={now ? <SheetBadge status={now.status} /> : undefined}
            >
              <span>{now?.period.name}</span>
              {office ? <span>{s.teacher}</span> : null}
            </CardListItem>
          );
        })}
      </CardList>
      <TableScroll label={label} className="hidden md:block">
        <Table>
          <thead>
            <tr>
              <Th>{office ? "Subject" : "Class and subject"}</Th>
              {office ? <Th>Teacher</Th> : null}
              {list[0]?.sheets.map((x) => (
                <Th key={x.period.id}>{x.period.name}</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.map((s) => (
              <tr key={s.id}>
                <Td>
                  <Link
                    className="inline-flex min-h-11 min-w-11 items-center font-semibold text-primary hover:underline"
                    href={`/grades/subject/${s.id}`}
                  >
                    {name(s)}
                  </Link>
                </Td>
                {office ? <Td>{s.teacher}</Td> : null}
                {s.sheets.map((x) => (
                  <Td key={x.period.id}>
                    <SheetBadge status={x.status} />
                  </Td>
                ))}
              </tr>
            ))}
          </tbody>
        </Table>
      </TableScroll>
    </>
  );
}

/** Every class with how far its grades are in each period. */
function ClassTable({
  classes,
  periods,
}: {
  classes: {
    id: string;
    name: string;
    periods: { id: string; status: SheetStatus; label: string }[];
  }[];
  periods: { id: string; name: string }[];
}) {
  return (
    <>
      <CardList label="Classes">
        {classes.map((c) => {
          const at = c.periods.findIndex((p) => p.status !== "locked");
          const now = c.periods[at === -1 ? c.periods.length - 1 : at];
          return (
            <CardListItem
              key={c.id}
              title={
                <Link
                  href={`/grades?class=${c.id}`}
                  className="inline-flex min-h-11 min-w-11 items-center font-semibold text-primary"
                >
                  {c.name}
                </Link>
              }
              badge={now ? <StatusBadge status={now.status} label={now.label} /> : undefined}
            >
              <span>{periods.find((p) => p.id === now?.id)?.name}</span>
            </CardListItem>
          );
        })}
      </CardList>
      <TableScroll label="Classes" className="hidden md:block">
        <Table>
          <thead>
            <tr>
              <Th>Class</Th>
              {periods.map((p) => (
                <Th key={p.id}>{p.name}</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {classes.map((c) => (
              <tr key={c.id}>
                <Td>
                  <Link
                    href={`/grades?class=${c.id}`}
                    className="inline-flex min-h-11 min-w-11 items-center font-semibold text-primary hover:underline"
                  >
                    {c.name}
                  </Link>
                </Td>
                {c.periods.map((p) => (
                  <Td key={p.id}>
                    <StatusBadge status={p.status} label={p.label} />
                  </Td>
                ))}
              </tr>
            ))}
          </tbody>
        </Table>
      </TableScroll>
    </>
  );
}

/** Students and parents: published scores and averages per term (SPEC.md 7.5 portals). */
export async function HighSchoolFamilyGrades({
  db,
  member,
  studentId,
}: {
  db: SchoolDb;
  member: CurrentMember;
  studentId?: string;
}) {
  const term = await currentTerm(db);
  const children = await familyChildren(db, member, term?.academic_year_id);
  const child = children.find((c) => c.id === studentId) ?? children[0];
  if (!child)
    return (
      <PageHeader title="Grades" description="No student record is linked to this account yet." />
    );
  const terms = term
    ? (await listTerms(db)).filter((t) => t.academic_year_id === term.academic_year_id).reverse()
    : [];
  const reports = (
    await Promise.all(
      terms.map(async (t) => {
        const report = await loadTermReport(db, child.id, t.id);
        return report ? { ...report, remarks: await loadRemarks(db, child.id, t.id) } : null;
      }),
    )
  ).filter((r) => r !== null);
  return (
    <>
      <PageHeader
        title={
          children.length > 1 || memberHas(member, ["parent"])
            ? `Grades: ${personName(child)}`
            : "My grades"
        }
        description={child.student_number}
      />
      <ChildSwitcher items={children} current={child.id} path="/grades" />
      {reports.length === 0 ? (
        <EmptyState
          icon={<GraduationCap />}
          title="No published grades yet"
          description="Grades appear here once the school publishes them."
        />
      ) : (
        <div className="flex flex-col gap-8">
          {reports.map((r) => (
            <Section
              key={r.term.id}
              title={r.term.label}
              id={`term-${r.term.id}`}
              description={`${r.gradeSection ?? ""}, average ${formatScore(r.overall)}, pass mark ${r.passMark}`}
              actions={
                <a
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                  href={`/reports/report-card/${child.id}/${r.term.id}`}
                >
                  Report card<span className="sr-only"> for {r.term.label}</span>
                </a>
              }
            >
              <TableScroll label={`Grades for ${r.term.label}`}>
                <Table>
                  <thead>
                    <tr>
                      <Th>Subject</Th>
                      {r.periods.map((p) => (
                        <Th key={p.id}>{p.name}</Th>
                      ))}
                      <Th>Average</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.subjects.map((s) => (
                      <tr key={s.sectionSubjectId}>
                        <Td className="font-semibold">{s.subject}</Td>
                        {r.periods.map((p) => (
                          <Td key={p.id}>
                            {s.scores.has(p.id) ? (s.scores.get(p.id) ?? 0).toFixed(2) : "-"}
                          </Td>
                        ))}
                        <Td className={s.passed === false ? "font-bold text-danger" : "font-bold"}>
                          {formatScore(s.average)}
                          {s.passed === false ? (
                            <span className="sr-only"> (below the pass mark)</span>
                          ) : null}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </TableScroll>
              {r.remarks.teacher || r.remarks.principal ? (
                <dl className="grid gap-3 md:grid-cols-2">
                  {(
                    [
                      ["Class teacher's remarks", r.remarks.teacher],
                      ["Principal's remarks", r.remarks.principal],
                    ] as const
                  ).map(([title, text]) =>
                    text ? (
                      <div
                        key={title}
                        className="rounded-xl border border-border bg-background px-4 py-3"
                      >
                        <dt className="text-sm font-bold text-primary-dark">{title}</dt>
                        <dd className="mt-1">{text}</dd>
                      </div>
                    ) : null,
                  )}
                </dl>
              ) : null}
            </Section>
          ))}
        </div>
      )}
    </>
  );
}
