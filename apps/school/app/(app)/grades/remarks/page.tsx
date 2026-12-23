import { Alert } from "@corex/ui/components/alert";
import { Button } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Label } from "@corex/ui/components/label";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { personName } from "@corex/product/format";
import { ArrowLeft, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { classOptions } from "@/lib/classes";
import { requireEdition } from "@/lib/edition";
import { currentTerm, listTerms, rows, termLabel } from "@/lib/queries";
import { REMARK_LENGTH } from "@/lib/remarks";
import { requireRoles } from "@/lib/session";
import { saveRemarks } from "./actions";

export const metadata: Metadata = { title: "Report card remarks" };

type Props = { searchParams: Promise<{ class?: string; term?: string }> };

/** The class teacher's or the Principal's words on each report card of a class. */
export default async function RemarksPage({ searchParams }: Props) {
  requireEdition("highschool");
  const { supabase, member } = await requireRoles(["teacher", "principal"]);
  const params = await searchParams;
  const principal = member.roles.includes("principal");
  const current = await currentTerm(supabase);
  const back = (
    <Link
      href="/grades"
      className="-mt-2 mb-1 inline-flex min-h-11 items-center gap-2 text-[15px] font-semibold text-primary hover:underline"
    >
      <ArrowLeft aria-hidden="true" className="size-4" />
      Grades
    </Link>
  );
  const classes = current
    ? (await classOptions(supabase, current.academic_year_id)).filter(
        (c) => c.students > 0 && (principal || c.teacherId === member.userId),
      )
    : [];
  const chosen = classes.find((c) => c.id === params.class) ?? classes[0];
  if (!current || !chosen)
    return (
      <>
        {back}
        <PageHeader title="Report card remarks" />
        <EmptyState
          icon={<Users />}
          title="No class"
          description="Remarks are written by the class teacher and the Principal."
        />
      </>
    );
  const terms = (await listTerms(supabase))
    .filter(
      (t) => t.academic_year_id === current.academic_year_id && t.starts_on <= current.starts_on,
    )
    .reverse();
  const term = terms.find((t) => t.id === params.term) ?? current;
  const students = rows(
    await supabase.rpc("class_report", { p_section: chosen.id, p_term: term.id }),
  );
  const own = (s: (typeof students)[number]) =>
    principal ? s.principal_remark : s.class_teacher_remark;
  const other = (s: (typeof students)[number]) =>
    principal ? s.class_teacher_remark : s.principal_remark;
  const missing = students.filter((s) => !own(s)).length;
  return (
    <>
      {back}
      <PageHeader
        title="Report card remarks"
        description={`${chosen.label}, ${termLabel(term)}. ${missing === 0 ? "Every student has a remark." : `${missing} of ${students.length} still without a remark.`}`}
      />
      {classes.length > 1 || terms.length > 1 ? (
        <form className="mb-5 flex flex-wrap items-end gap-3" aria-label="Choose a class">
          {classes.length > 1 ? (
            <div className="flex w-48 flex-col gap-1.5">
              <Label htmlFor="class">Class</Label>
              <Select id="class" name="class" defaultValue={chosen.id}>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}
          <div className="flex w-48 flex-col gap-1.5">
            <Label htmlFor="term">Semester</Label>
            <Select id="term" name="term" defaultValue={term.id}>
              {terms.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </div>
          <Button type="submit" variant="secondary">
            Open
          </Button>
        </form>
      ) : null}
      <Alert tone="info" className="mb-5">
        Families read these words on the report card, beside the published grades.
      </Alert>
      <ActionForm
        key={`${chosen.id}|${term.id}`}
        action={saveRemarks}
        aria-label="Remarks"
        resetOnSuccess={false}
      >
        <input type="hidden" name="section_id" value={chosen.id} />
        <input type="hidden" name="term_id" value={term.id} />
        <ul className="divide-y divide-border-subtle rounded-2xl border border-border bg-background px-4 md:px-5">
          {students.map((s) => (
            <li
              key={s.student_id}
              className="grid gap-x-6 gap-y-2 py-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
            >
              <div>
                <Label htmlFor={`remark-${s.student_id}`} className="text-base">
                  {personName(s)}
                </Label>
                <p className="text-sm text-muted">
                  {s.average === null ? (
                    "No published grades"
                  ) : (
                    <>
                      Average{" "}
                      <span className="font-semibold text-ink tabular-nums">
                        {Number(s.average).toFixed(1)}
                      </span>
                      {s.below > 0 ? (
                        <span className="font-semibold text-danger">
                          , below the pass mark in {s.below}{" "}
                          {s.below === 1 ? "subject" : "subjects"}
                        </span>
                      ) : null}
                    </>
                  )}
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <Textarea
                  id={`remark-${s.student_id}`}
                  name={`remark_${s.student_id}`}
                  rows={2}
                  maxLength={REMARK_LENGTH}
                  defaultValue={own(s) ?? ""}
                />
                {other(s) ? (
                  <p className="text-sm text-ink-soft">
                    <span className="font-semibold">
                      {principal ? "Class teacher" : "Principal"}:
                    </span>{" "}
                    {other(s)}
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
        <div className="sticky bottom-20 z-10 flex justify-end rounded-2xl border border-border bg-background p-3 shadow-md md:bottom-4">
          <SubmitButton className="max-sm:w-full">Save remarks</SubmitButton>
        </div>
      </ActionForm>
    </>
  );
}
