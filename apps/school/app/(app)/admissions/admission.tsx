import { date, personName, todayIso } from "@corex/product/format";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { cn } from "@corex/ui/lib/utils";
import { BookOpen, Check, CircleCheck, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { FormField } from "@/components/action-form";
import {
  type Draft,
  draftName,
  firstUnfinished,
  PAPER_KEYS,
  PAPERS,
  sexAndAge,
  STEP_LABEL,
  STEPS,
  type Step,
  stepErrors,
} from "@/lib/admission";
import { type ClassOption, classOptions } from "@/lib/classes";
import { getSettings } from "@/lib/org";
import { currentTerm, rows } from "@/lib/queries";
import type { SchoolDb } from "@/lib/supabase";
import { FinishForm } from "./finish-form";
import { GuardianStep, RelationshipSelect } from "./guardian-boxes";
import { StepForm } from "./step-form";

type Props = { db: SchoolDb; id: string; draft: Draft; step: Step; isNew?: boolean };

/** One step of an admission, with the steps above it and what is known so far beside it. */
export async function Admission({ db, id, draft, step, isNew = false }: Props) {
  const [settings, term] = await Promise.all([getSettings(), currentTerm(db)]);
  const today = todayIso(settings.timezone);
  const classes = term ? await classOptions(db, term.academic_year_id) : [];
  const { first_name, last_name, date_of_birth } = draft.student;
  const checked = Boolean(first_name && last_name && date_of_birth);
  const same = checked
    ? rows(
        await db.rpc("find_possible_duplicates", {
          p_first_name: first_name ?? "",
          p_last_name: last_name ?? "",
          p_date_of_birth: date_of_birth ?? "",
        }),
      )
    : [];
  const chosen = classes.find((c) => c.id === draft.section_id);
  const header = (
    <PageHeader
      title="Admit a student"
      description="You can stop and come back. Nothing is final until the last step."
    />
  );
  if (classes.length === 0)
    return (
      <>
        {header}
        <EmptyState
          icon={<BookOpen />}
          title="Set up this year's classes first"
          description="A new student is placed in a class of the current year."
          action={
            <Link href="/academics" className={buttonVariants({ variant: "secondary" })}>
              Open Classes
            </Link>
          }
        />
      </>
    );

  return (
    <>
      {header}
      <Steps id={id} draft={draft} step={step} today={today} isNew={isNew} />
      <div className="grid items-start gap-4 md:gap-5 lg:grid-cols-[1.6fr_1fr]">
        <div className="min-w-0">
          {step === "review" ? (
            <Review
              id={id}
              draft={draft}
              chosen={chosen}
              today={today}
              duplicate={same.length > 0}
            />
          ) : (
            <StepForm key={step} draftId={id} isNew={isNew} step={step}>
              <Boxes draft={draft} step={step} classes={classes} />
            </StepForm>
          )}
        </div>
        <Panel
          id="so-far"
          title={step === "review" ? "Checked for you" : "So far"}
          className="max-lg:order-last"
        >
          {step === "review" ? null : Object.keys(draft.student).length === 0 ? (
            <p className="text-muted">What you fill in is shown here.</p>
          ) : (
            <>
              <p>
                <strong className="text-lg">{draftName(draft)}</strong>
                <br />
                <span className="text-muted">
                  {sexAndAge(draft.student.sex, date_of_birth, today)}
                </span>
              </p>
              <Facts
                items={[
                  ["Born", date_of_birth ? date(date_of_birth, settings.timezone) : undefined],
                  ["Lives in", draft.student.address],
                  ["Nationality", draft.student.nationality],
                  ["Last school", draft.student.previous_school],
                  [
                    draft.guardians.length === 1 ? "Guardian" : "Guardians",
                    draft.guardians
                      .map((g) => [g.first_name, g.last_name].filter(Boolean).join(" "))
                      .filter(Boolean)
                      .join(", "),
                  ],
                  ["Class", chosen?.label],
                ]}
              />
            </>
          )}
          {checked ? (
            same.length === 0 ? (
              <p
                className={cn(
                  "flex items-start gap-2 text-[15px]",
                  step !== "review" && "border-t border-border-subtle pt-3",
                )}
              >
                <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
                No other student has this name and birth date.
              </p>
            ) : (
              <div className="flex items-start gap-2 rounded-lg bg-warning-subtle px-3 py-2.5 text-[15px] text-warning">
                <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
                <p>
                  Same name and birth date:{" "}
                  {same.map((s, i) => (
                    <span key={s.id}>
                      {i > 0 ? ", " : ""}
                      <Link href={`/students/${s.id}`} className="font-semibold underline">
                        {personName(s)} ({s.student_number})
                      </Link>
                    </span>
                  ))}
                </p>
              </div>
            )
          ) : null}
        </Panel>
      </div>
    </>
  );
}

function Steps({
  id,
  draft,
  step,
  today,
  isNew,
}: {
  id: string;
  draft: Draft;
  step: Step;
  today: string;
  isNew: boolean;
}) {
  const at = STEPS.indexOf(step);
  const reach = STEPS.indexOf(firstUnfinished(draft, today) ?? "review");
  return (
    <nav aria-label="Steps" className="mb-5">
      <ol className="grid grid-cols-5 gap-1.5 md:gap-2">
        {STEPS.map((s, i) => {
          const current = i === at;
          const done = i < at && Object.keys(stepErrors(draft, s, today)).length === 0;
          const box = cn(
            "flex min-h-12 items-center gap-3 rounded-xl border px-2 text-[15px] font-semibold max-lg:justify-center lg:px-3.5",
            current
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-background text-ink-soft",
          );
          const inside = (
            <>
              <span
                aria-hidden="true"
                className={cn(
                  "inline-flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold",
                  current ? "bg-background text-primary-dark" : "bg-tint text-primary-dark",
                )}
              >
                {done ? <Check className="size-4" /> : i + 1}
              </span>
              {/* On phones only the number shows; the name stays for screen readers. */}
              <span className="max-lg:hidden">{STEP_LABEL[s]}</span>
              <span className="sr-only bg-background text-ink lg:hidden">{STEP_LABEL[s]}</span>
              {done ? <span className="sr-only">, done</span> : null}
            </>
          );
          return (
            <li key={s}>
              {!current && !isNew && i <= reach ? (
                <Link
                  href={`/admissions/${id}?step=${s}`}
                  className={cn(box, "transition-colors duration-150 hover:border-primary")}
                >
                  {inside}
                </Link>
              ) : (
                <span className={box} aria-current={current ? "step" : undefined}>
                  {inside}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-sm font-semibold text-ink-soft lg:hidden" aria-hidden="true">
        Step {at + 1} of {STEPS.length}: {STEP_LABEL[step]}
      </p>
    </nav>
  );
}

function Boxes({
  draft,
  step,
  classes,
}: {
  draft: Draft;
  step: Exclude<Step, "review">;
  classes: ClassOption[];
}) {
  const s = draft.student;
  switch (step) {
    case "student":
      return (
        <>
          <Panel id="student" title="Student">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField name="first_name" label="First name" required>
                <Input defaultValue={s.first_name} autoComplete="off" />
              </FormField>
              <FormField name="middle_name" label="Middle name">
                <Input defaultValue={s.middle_name} autoComplete="off" />
              </FormField>
              <FormField name="last_name" label="Last name" required>
                <Input defaultValue={s.last_name} autoComplete="off" />
              </FormField>
              <FormField name="sex" label="Girl or boy" required>
                <Select defaultValue={s.sex ?? ""}>
                  <option value="">Choose</option>
                  <option value="female">Girl</option>
                  <option value="male">Boy</option>
                </Select>
              </FormField>
              <FormField name="date_of_birth" label="Date of birth" required>
                <Input type="date" defaultValue={s.date_of_birth} />
              </FormField>
              <FormField name="nationality" label="Nationality">
                <Input defaultValue={s.nationality} autoComplete="off" />
              </FormField>
              <FormField name="address" label="Address" className="sm:col-span-2">
                <Textarea rows={2} defaultValue={s.address} />
              </FormField>
              <FormField name="phone" label="Student's own phone">
                <Input type="tel" defaultValue={s.phone} autoComplete="off" />
              </FormField>
            </div>
          </Panel>
          <Panel id="previous" title="Last school">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField name="previous_school" label="Name of the school">
                <Input defaultValue={s.previous_school} autoComplete="off" />
              </FormField>
              <FormField name="previous_grade" label="Last grade finished">
                <Input defaultValue={s.previous_grade} autoComplete="off" />
              </FormField>
            </div>
          </Panel>
        </>
      );
    case "guardians":
      return (
        <>
          <GuardianStep guardians={draft.guardians} />
          <Panel id="emergency" title="In an emergency, call">
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField name="emergency_name" label="Name">
                <Input defaultValue={s.emergency_name} autoComplete="off" />
              </FormField>
              <FormField name="emergency_relationship" label="Who is this?">
                <RelationshipSelect value={s.emergency_relationship} />
              </FormField>
              <FormField name="emergency_phone" label="Emergency phone">
                <Input type="tel" defaultValue={s.emergency_phone} autoComplete="off" />
              </FormField>
            </div>
          </Panel>
        </>
      );
    case "class":
      return (
        <Panel id="class" title="Class" caption="The number of students in each class is shown.">
          <FormField name="section_id" label="Class" required className="max-w-md">
            <Select defaultValue={draft.section_id ?? ""}>
              <option value="">Choose a class</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label} ({c.students} {c.students === 1 ? "student" : "students"})
                </option>
              ))}
            </Select>
          </FormField>
        </Panel>
      );
    case "papers":
      return (
        <Panel
          id="papers"
          title="Papers received"
          caption="Tick what the family handed in. The rest can follow later."
        >
          <div className="divide-y divide-border-subtle">
            {PAPER_KEYS.map((p) => (
              <label key={p} className="flex min-h-12 cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  name="papers"
                  value={p}
                  defaultChecked={draft.papers.includes(p)}
                  className="size-5 accent-primary"
                />
                {PAPERS[p]}
              </label>
            ))}
          </div>
        </Panel>
      );
  }
}

function Review({
  id,
  draft,
  chosen,
  today,
  duplicate,
}: {
  id: string;
  draft: Draft;
  chosen: ClassOption | undefined;
  today: string;
  duplicate: boolean;
}) {
  const s = draft.student;
  const unfinished = firstUnfinished(draft, today);
  const link = (step: Step) => ({ href: `/admissions/${id}?step=${step}`, label: "Change" });
  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <Panel id="review-student" title="Student" link={link("student")}>
        <Facts
          items={[
            ["Name", draftName(draft)],
            ["Girl or boy", s.sex === "female" ? "Girl" : s.sex === "male" ? "Boy" : undefined],
            ["Born", s.date_of_birth ? date(s.date_of_birth) : undefined],
            ["Nationality", s.nationality],
            ["Address", s.address],
            ["Phone", s.phone],
            ["Last school", [s.previous_school, s.previous_grade].filter(Boolean).join(", ")],
          ]}
        />
      </Panel>
      <Panel id="review-guardians" title="Guardians" link={link("guardians")}>
        <Facts
          items={[
            ...draft.guardians.map((g, i): [string, string] => [
              i === 0 ? "Main contact" : `Guardian ${i + 1}`,
              [
                [g.first_name, g.last_name].filter(Boolean).join(" "),
                g.relationship?.toLowerCase(),
                g.phone,
              ]
                .filter(Boolean)
                .join(", "),
            ]),
            ["In an emergency", [s.emergency_name, s.emergency_phone].filter(Boolean).join(", ")],
          ]}
        />
      </Panel>
      <Panel id="review-class" title="Class" link={link("class")}>
        <p className="font-semibold">{chosen?.label ?? "Not chosen yet"}</p>
      </Panel>
      <Panel id="review-papers" title="Papers received" link={link("papers")}>
        <p>
          {draft.papers.length > 0
            ? draft.papers.map((p) => PAPERS[p]).join(", ")
            : "None yet. They can be ticked later on the student's page."}
        </p>
      </Panel>
      {unfinished ? (
        <p className="rounded-lg bg-warning-subtle px-4 py-3 font-medium text-warning">
          Something is still missing.{" "}
          <Link href={`/admissions/${id}?step=${unfinished}`} className="underline">
            Finish &quot;{STEP_LABEL[unfinished]}&quot;
          </Link>
        </p>
      ) : (
        <FinishForm draftId={id} duplicate={duplicate} />
      )}
    </div>
  );
}

function Facts({ items }: { items: [string, string | undefined][] }) {
  return (
    <dl className="divide-y divide-border-subtle text-[15px]">
      {items
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <div
            key={label}
            className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 py-2 first:pt-0 last:pb-0"
          >
            <dt className="text-muted">{label}</dt>
            <dd className="font-semibold wrap-anywhere">{value}</dd>
          </div>
        ))}
    </dl>
  );
}
