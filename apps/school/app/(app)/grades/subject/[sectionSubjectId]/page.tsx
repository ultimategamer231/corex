import { configNumber } from "@corex/core/settings";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { isUuid } from "@corex/product/ids";
import { Alert } from "@corex/ui/components/alert";
import { PageHeader } from "@corex/ui/components/page-header";
import { TabLinks } from "@corex/ui/components/tab-links";
import { ArrowLeft, Undo2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PendingSheets } from "@/components/pending";
import { StatusBadge } from "@/components/status-badge";
import { semesterAverage } from "@/lib/averages";
import { requireEdition } from "@/lib/edition";
import { SHEET_LABEL, sheetStatus } from "@/lib/grade-check";
import { loadGradeSheet } from "@/lib/grade-sheet";
import { getSettings } from "@/lib/org";
import { currentTerm, termLabel } from "@/lib/queries";
import { GRADES_OFFICE, REGISTRAR } from "@/lib/roles";
import { getRules } from "@/lib/rules";
import { memberHas, requireRoles } from "@/lib/session";
import { approvePeriod, lockPeriod, reopenPeriod } from "../../actions";
import { SheetForm } from "./sheet-form";

export const metadata: Metadata = { title: "Grade sheet" };

type Props = {
  params: Promise<{ sectionSubjectId: string }>;
  searchParams: Promise<{ period?: string }>;
};

/** Status of a set of grades: the least advanced one decides, as in the grade_sheets view. */
function periodStatus(statuses: string[]): string {
  if (statuses.length === 0) return "not started";
  return ["draft", "submitted", "approved"].find((s) => statuses.includes(s)) ?? "locked";
}

export default async function GradeSheetPage({ params, searchParams }: Props) {
  const { supabase, member } = await requireRoles([...GRADES_OFFICE, "teacher"]);
  requireEdition("highschool");
  const { sectionSubjectId } = await params;
  if (!isUuid(sectionSubjectId)) notFound();
  const office = memberHas(member, GRADES_OFFICE);
  const [rules, settings, term] = await Promise.all([
    getRules(),
    getSettings(),
    currentTerm(supabase),
  ]);
  if (!term) return <PageHeader title="Grade sheet" description="Set a current term first." />;
  const sheet = await loadGradeSheet(supabase, sectionSubjectId, term.id);
  if (!sheet || (!office && sheet.teacherId !== member.userId)) notFound();
  const teaches = sheet.teacherId === member.userId;
  const approver = memberHas(member, rules.gradeApprovers);
  const approverName = rules.principalApproves ? "Principal" : "Registrar";
  const { periods, scores } = sheet;
  const wanted = (await searchParams).period;
  // Without ?period=, open the first period that is not published yet: the one in progress.
  const period =
    periods.find((p) => p.id === wanted) ??
    periods.find(
      (p) => !scores.some((s) => s.marking_period_id === p.id && s.status === "locked"),
    ) ??
    periods[0];
  const title = `${sheet.class}, ${sheet.subject}`;
  const back = (
    <Link
      href={office ? "/grades?view=all" : "/grades"}
      className="mb-1 inline-flex min-h-11 items-center gap-2 font-semibold text-primary"
    >
      <ArrowLeft aria-hidden="true" className="size-4" />
      All grade sheets
    </Link>
  );
  if (!period)
    return (
      <>
        {back}
        <PageHeader title={title} description={termLabel(term)} />
        <p className="text-muted">
          The current term has no marking periods yet. The Registrar adds them under Classes.
        </p>
      </>
    );

  const students = sheet.students(period.id);
  const saved = students.flatMap((s) => (s.saved ? [s.saved] : []));
  const status = periodStatus(saved.map((s) => s.status));
  const editable = saved.every((s) => s.status === "draft");
  const sentBack = editable ? saved.find((s) => s.sentBack)?.sentBack : null;
  const shown = sheetStatus(status, sentBack);
  // Without the Principal's rule the Registrar may submit for a teacher.
  const maySubmit = teaches || (!rules.principalApproves && memberHas(member, REGISTRAR));
  const reopen = rules.principalApproves && status === "submitted" ? "Send back" : "Reopen";
  const fields = { section_subject_id: sheet.id, marking_period_id: period.id };
  const before = periods[periods.findIndex((p) => p.id === period.id) - 1];
  const forAverage = periods.map((p) => ({
    id: p.id,
    number: p.number,
    name: p.name,
    isExam: p.is_exam,
    weight: p.weight,
  }));

  return (
    <>
      {back}
      <PageHeader
        title={title}
        description={
          <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1">
            {period.name}, {students.length} students
            <StatusBadge status={shown} label={SHEET_LABEL[shown]} />
          </span>
        }
        actions={
          <>
            {approver && status === "submitted" && !teaches ? (
              <ConfirmAction
                action={approvePeriod}
                fields={fields}
                triggerLabel={`Approve ${period.name}`}
                triggerVariant="primary"
                triggerSize="md"
                title={`Approve ${period.name} grades?`}
                description={
                  rules.principalApproves
                    ? "Families see the grades at once, and they appear on report cards."
                    : "Approved grades can then be published to families."
                }
                confirmLabel="Approve"
                variant="primary"
              />
            ) : null}
            {approver && status === "approved" ? (
              <ConfirmAction
                action={lockPeriod}
                fields={fields}
                triggerLabel={`Publish ${period.name}`}
                triggerVariant="primary"
                triggerSize="md"
                title={`Publish ${period.name} grades?`}
                description="Families see the grades at once, and they appear on report cards. They cannot be changed unless you reopen them with a reason."
                confirmLabel="Publish grades"
                variant="primary"
              />
            ) : null}
            {approver && !editable ? (
              <ConfirmAction
                action={reopenPeriod}
                fields={fields}
                triggerLabel={`${reopen} ${period.name}`}
                triggerSize="md"
                title={`${reopen} ${period.name} grades?`}
                description="The teacher can change them again and sees your reason on the sheet. The reason is also kept in the activity log."
                confirmLabel={`${reopen} grades`}
                reasonLabel="Reason"
              />
            ) : null}
          </>
        }
      />
      <TabLinks
        label="Marking periods"
        className="mb-5"
        tabs={periods.map((p) => ({
          href: `/grades/subject/${sheet.id}?period=${p.id}`,
          label: p.name,
          active: p.id === period.id,
        }))}
      />
      {approver && teaches && status === "submitted" ? (
        <Alert tone="info" className="mb-5">
          You teach this subject, so another {approverName} must approve its grades.
        </Alert>
      ) : null}
      {sentBack ? (
        <div className="mb-5 flex items-start gap-3 rounded-xl bg-warning-subtle px-4 py-3.5 text-warning">
          <Undo2 aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div>
            <p className="font-bold">The {approverName} sent this back</p>
            <p className="text-notice">{sentBack}</p>
          </div>
        </div>
      ) : null}
      {!editable ? (
        <Alert tone="info" className="mb-5">
          {period.name} grades are {SHEET_LABEL[shown].toLowerCase()}.{" "}
          {approver
            ? "They cannot be changed unless you reopen them."
            : `They cannot be changed unless the ${approverName} sends them back.`}
        </Alert>
      ) : null}
      {students.length === 0 ? (
        <p className="text-muted">No students are placed in this class yet.</p>
      ) : (
        <>
          <PendingSheets table="period_scores" label="Grades waiting to sync" />
          <SheetForm
            fields={fields}
            period={period.name}
            before={before?.name}
            approver={approverName}
            passMark={configNumber(settings, "pass_mark", 70)}
            canEdit={editable && teaches}
            canSubmit={editable && maySubmit}
            again={Boolean(sentBack)}
            students={students.map((s) => ({
              id: s.id,
              name: s.name,
              number: s.number,
              gradeId: s.saved?.id ?? crypto.randomUUID(),
              saved: s.saved ? s.saved.score : null,
              before: before ? (s.grades.get(before.id) ?? null) : null,
              average: semesterAverage(
                forAverage,
                [...s.grades].map(([markingPeriodId, score]) => ({ markingPeriodId, score })),
              ),
            }))}
          />
        </>
      )}
    </>
  );
}
