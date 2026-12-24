import { date } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { cn } from "@corex/ui/lib/utils";
import { Check, Circle, Printer } from "lucide-react";
import Link from "next/link";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { MEDICINE_COLUMNS, medicineUse } from "@/lib/prescriptions";
import type { ClinicDb } from "@/lib/supabase";
import { loadSummaries, type Summary, whenText } from "@/lib/ward-care";
import type { Stay } from "@/lib/wards";
import { saveSummary } from "../care-actions";

/** What the patient takes along, and what is still missing before the bed is empty. */
export async function GoingHome({
  db,
  stay,
  doctor,
  billOpen,
  clinicians,
  today,
  timezone: tz,
  children,
}: {
  db: ClinicDb;
  stay: Stay;
  doctor: boolean;
  billOpen: boolean;
  clinicians: { id: string; name: string }[];
  today: string;
  timezone: string;
  /** How the patient leaves. */
  children: React.ReactNode;
}) {
  const [summaries, home, vitals, note] = await Promise.all([
    loadSummaries(db, stay.id),
    db
      .from("prescription_items")
      .select(MEDICINE_COLUMNS)
      .eq("encounter_id", stay.encounter_id)
      .eq("for_home", true)
      .is("stopped_at", null)
      .order("created_at")
      .order("id")
      .then(rows),
    db
      .from("vitals")
      .select("recorded_at")
      .eq("patient_id", stay.patient_id)
      .gte("recorded_at", stay.admitted_at ?? stay.asked_at)
      .order("recorded_at", { ascending: false })
      .limit(1)
      .then(rows),
    doctor
      ? db
          .from("clinical_notes")
          .select("assessment")
          .eq("encounter_id", stay.encounter_id)
          .not("signed_at", "is", null)
          .order("signed_at", { ascending: false })
          .limit(1)
          .then(rows)
      : [],
  ]);
  const draft = summaries.find((s) => !s.signed_at);
  const signed = summaries.find((s) => s.signed_at);
  const name = new Map(clinicians.map((c) => [c.id, c.name]));
  const [last] = vitals;
  const checks = [
    {
      done: Boolean(last),
      label: "Last vital signs",
      detail: last ? whenText(last.recorded_at, today, tz) : "Not checked in this stay",
    },
    {
      done: home.length > 0,
      label: "Medicines to take home",
      detail: home.length
        ? home.map((m) => m.medicine).join(", ")
        : "None written. The doctor adds them in the visit.",
    },
    {
      done: Boolean(signed),
      label: "Summary for the patient",
      detail: signed ? "Signed" : draft ? "Still a draft" : "Not written yet",
    },
    {
      done: !billOpen,
      label: "Bill",
      detail: billOpen
        ? "Something is still open. Send the family to the cashier. It never keeps a patient in bed."
        : "Everything is paid",
    },
  ];
  const showForm = doctor && (stay.status === "in" || stay.status === "left");
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-6">
        {children}
        <Panel
          id="summary"
          title="Summary for the patient"
          caption="In plain words. The patient takes it along and shows it to the next doctor."
        >
          {signed ? (
            <>
              <SummaryText summary={signed} name={name} timezone={tz} />
              <div>
                <a
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                  href={`/wards/${stay.id}/summary`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Printer aria-hidden="true" />
                  Print the summary
                  <span className="sr-only"> (opens a new tab)</span>
                </a>
              </div>
            </>
          ) : doctor ? null : (
            <p className="text-muted">The doctor has not signed it yet.</p>
          )}
          {showForm && !signed ? (
            <SummaryForm
              admissionId={stay.id}
              start={draft ?? { what_it_was: note[0]?.assessment ?? null, come_back_to: null }}
              clinicians={clinicians}
              doctorId={stay.doctor_id}
              today={today}
            />
          ) : null}
          {showForm && signed ? (
            <details open={Boolean(draft)}>
              <summary className="min-h-11 cursor-pointer content-center font-semibold text-primary">
                {draft ? "A correction is not signed yet" : "Correct this summary"}
              </summary>
              <SummaryForm
                admissionId={stay.id}
                start={draft ?? signed}
                why={draft?.correction_reason ?? ""}
                clinicians={clinicians}
                doctorId={stay.doctor_id}
                today={today}
              />
            </details>
          ) : null}
        </Panel>
      </div>
      <Panel id="before" title={stay.status === "in" ? "Before leaving" : "When the patient left"}>
        <ul className="-my-3 flex flex-col divide-y divide-border">
          {checks.map((c) => (
            <li key={c.label} className="flex items-start gap-3 py-3">
              {c.done ? (
                <Check aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
              ) : (
                <Circle aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-warning" />
              )}
              <div className="min-w-0">
                <p className="font-semibold">
                  {c.label}
                  <span className="sr-only">{c.done ? " (ready)" : " (open)"}</span>
                </p>
                <p className={cn("text-[15px]", c.done ? "text-muted" : "text-ink-soft")}>
                  {c.detail}
                </p>
              </div>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2 border-t border-border pt-4">
          {doctor && home.length === 0 && stay.status === "in" ? (
            <Link
              className={buttonVariants({ variant: "secondary", size: "sm" })}
              href={`/encounters/${stay.encounter_id}#prescription`}
            >
              Write medicines for home
            </Link>
          ) : null}
          {doctor && stay.leaving === "other_hospital" ? (
            <Link
              className={buttonVariants({ variant: "secondary", size: "sm" })}
              href={`/encounters/${stay.encounter_id}#referrals`}
            >
              Write the letter for the other hospital
            </Link>
          ) : null}
          <a
            className={buttonVariants({ variant: "secondary", size: "sm" })}
            href={`/wards/${stay.id}/against-advice`}
            target="_blank"
            rel="noreferrer"
          >
            <Printer aria-hidden="true" />
            Form for leaving against advice
            <span className="sr-only"> (opens a new tab)</span>
          </a>
        </div>
        {home.length ? (
          <div className="border-t border-border pt-4">
            <h3 className="font-bold">At home</h3>
            <ul className="mt-1 flex flex-col gap-2">
              {home.map((m) => (
                <li key={m.id}>
                  <span className="font-semibold">{m.medicine}</span>
                  <span className="block text-sm text-ink-soft">{medicineUse(m)}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Panel>
    </div>
  );
}

function SummaryText({
  summary: s,
  name,
  timezone,
}: {
  summary: Summary;
  name: Map<string, string>;
  timezone: string;
}) {
  const parts = [
    ["What it was", s.what_it_was],
    ["What was done", s.what_was_done],
    ["At home", s.at_home],
    [
      "Come back",
      s.come_back_on
        ? [date(s.come_back_on, "UTC"), name.get(s.come_back_to ?? "")].filter(Boolean).join(", ")
        : null,
    ],
  ].filter(([, text]) => text);
  return (
    <>
      <dl className="flex flex-col gap-3">
        {parts.map(([label, text]) => (
          <div key={label}>
            <dt className="text-sm font-semibold text-muted">{label}</dt>
            <dd className="break-words whitespace-pre-line">{text}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-muted">
        Signed by {name.get(s.written_by) ?? "a former doctor"}, {date(s.signed_at ?? "", timezone)}
        {s.correction_reason ? `. Version ${s.version}, corrected: ${s.correction_reason}` : ""}
      </p>
    </>
  );
}

function SummaryForm({
  admissionId,
  start,
  why,
  clinicians,
  doctorId,
  today,
}: {
  admissionId: string;
  start: Partial<Summary>;
  /** Only for a correction: what was wrong before. */
  why?: string;
  clinicians: { id: string; name: string }[];
  doctorId: string;
  today: string;
}) {
  return (
    <ActionForm action={saveSummary} aria-label="Summary for the patient" resetOnSuccess={false}>
      <input type="hidden" name="admission_id" value={admissionId} />
      {why === undefined ? null : (
        <FormField name="why" label="What was wrong in the signed one" required>
          <Input autoComplete="off" defaultValue={why} maxLength={300} />
        </FormField>
      )}
      <FormField name="what_it_was" label="What it was" required>
        <Textarea rows={2} defaultValue={start.what_it_was ?? ""} maxLength={1000} />
      </FormField>
      <FormField name="what_was_done" label="What was done" required>
        <Textarea rows={3} defaultValue={start.what_was_done ?? ""} maxLength={2000} />
      </FormField>
      <FormField
        name="at_home"
        label="At home"
        hint="Rest, food, and when to come back at once. The medicines are printed by themselves."
      >
        <Textarea rows={3} defaultValue={start.at_home ?? ""} maxLength={2000} />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField name="come_back_on" label="Come back on">
          <Input type="date" min={today} defaultValue={start.come_back_on ?? ""} />
        </FormField>
        <FormField name="come_back_to" label="With">
          <Select defaultValue={start.come_back_to ?? doctorId}>
            <option value="">Any doctor</option>
            {clinicians.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </FormField>
      </div>
      <Alert tone="info" role="note">
        Once signed it cannot be changed, only corrected with a new version.
      </Alert>
      <div className="flex flex-wrap gap-2">
        <SubmitButton variant="accent" name="then" value="sign">
          Sign the summary
        </SubmitButton>
        <SubmitButton variant="secondary" name="then" value="draft">
          Save as a draft
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
