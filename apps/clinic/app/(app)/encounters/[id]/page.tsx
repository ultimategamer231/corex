import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { PageHeader } from "@corex/ui/components/page-header";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { cn } from "@corex/ui/lib/utils";
import { formatDateTime } from "@corex/core/dates";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { AllergyBanner } from "@/components/patient-picker";
import { Section } from "@corex/product/components/section";
import { PendingRecords } from "@/components/pending";
import { VitalsForm } from "@/components/vitals-form";
import { VitalsTable } from "@/components/vitals-table";
import { ageText, loadClinicians, SEX } from "@/lib/clinic";
import { personName, todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { type LabResult, labList, loadResults } from "@/lib/lab";
import { getSettings } from "@/lib/org";
import { patientPlans } from "@/lib/plans";
import { MEDICINE_COLUMNS } from "@/lib/prescriptions";
import { rows } from "@corex/product/queries";
import { CLINICAL, CLINICIAN } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { VisitLab } from "@/components/visit-lab";
import { VisitPlans } from "@/components/visit-plans";
import { VisitPrescription } from "@/components/visit-prescription";
import { VisitServices } from "@/components/visit-services";
import { VisitWard } from "@/components/visit-ward";
import { getFeatures } from "@/lib/feature-state";
import { freeBeds, loadWards, openStays, staysOf } from "@/lib/wards";
import { amendNote, closeVisit, deleteDraft, referPatient, saveNote, signNote } from "../actions";

export const metadata: Metadata = { title: "Visit" };

const NOTE_FIELDS = [
  ["complaints", "Presenting complaints", 2],
  ["history", "History", 3],
  ["examination", "Examination", 3],
  ["assessment", "Assessment (diagnosis)", 2],
  ["plan", "Plan", 3],
  ["prescriptions_text", "Prescriptions", 3],
] as const;

type Note = {
  id: string;
  version: number;
  supersedes_id: string | null;
  author_id: string;
  signed_at: string | null;
  created_at: string;
  updated_at: string;
} & Record<(typeof NOTE_FIELDS)[number][0], string | null>;

/**
 * The visit: vitals for clinical staff, notes for clinicians (CLN-01). Notes are
 * drafted, signed, and corrected only through new versions (CLN-03).
 */
export default async function EncounterPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase, member } = await requireRoles(CLINICAL);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const settings = await getSettings();
  const tz = settings.timezone;
  const encounter = await supabase
    .from("encounters")
    .select(
      "id, status, opened_at, closed_at, clinician_id, patients(id, patient_number, first_name, middle_name, last_name, sex, date_of_birth, has_allergies, allergy_notes)",
    )
    .eq("id", id)
    .maybeSingle()
    .then(rows);
  const p = encounter?.patients;
  if (!encounter || !p) notFound();
  const logged = await supabase.rpc("log_view", { p_table_name: "encounters", p_record_id: id });
  if (logged.error) throw new Error(logged.error.message);

  const open = encounter.status === "open";
  const isClinician = memberHas(member, CLINICIAN);
  const { on } = await getFeatures();
  const [vitals, notes, clinicians, referrals, charges, tests, plans, medicines, names, dispensed] =
    await Promise.all([
      supabase
        .from("vitals")
        .select(
          "id, recorded_at, temperature_c, pulse_bpm, bp_systolic, bp_diastolic, resp_rate, spo2, weight_kg, height_cm",
        )
        .eq("encounter_id", id)
        .order("recorded_at", { ascending: false })
        .then(rows),
      isClinician
        ? supabase
            .from("clinical_notes")
            .select(
              "id, version, supersedes_id, author_id, signed_at, created_at, updated_at, complaints, history, examination, assessment, plan, prescriptions_text",
            )
            .eq("encounter_id", id)
            .order("created_at")
            .then((r) => rows(r) as Note[])
        : Promise.resolve([] as Note[]),
      loadClinicians(supabase),
      isClinician
        ? supabase
            .from("referrals")
            .select("id, from_doctor, to_doctor, to_place, letter, created_at")
            .eq("encounter_id", id)
            .order("created_at")
            .then(rows)
        : Promise.resolve([]),
      supabase.rpc("visit_services", { p_encounter_id: id }).then(rows),
      labList(supabase, { p_encounter_id: id, p_limit: 100 }),
      patientPlans(supabase, p.id, { openOnly: true }),
      isClinician
        ? supabase
            .from("prescription_items")
            .select(MEDICINE_COLUMNS)
            .eq("encounter_id", id)
            .order("created_at")
            .order("id")
            .then(rows)
        : Promise.resolve([]),
      isClinician && open ? supabase.rpc("medicine_names").then(rows) : Promise.resolve([]),
      isClinician && on.has("pharmacy")
        ? supabase.rpc("visit_dispensings", { p_encounter_id: id }).then(rows)
        : Promise.resolve([]),
    ]);
  // The tests have their own panel.
  const testCharges = new Set(tests.map((t) => t.charge_id));
  const services = charges.filter((c) => !testCharges.has(c.id));
  const results = isClinician
    ? await loadResults(
        supabase,
        tests.map((t) => t.id),
      )
    : new Map<string, LabResult[]>();
  const offers = open
    ? await supabase
        .from("services")
        .select("id, name, price_minor, currency, kind")
        .eq("active", true)
        .order("name")
        .then(rows)
    : [];
  const stays = await staysOf(supabase, { visit: id });
  const inWard = stays.some((x) => x.status === "waiting" || x.status === "in");
  const canAskBed = open && isClinician && !inWard && on.has("wards");
  const [wards, taken] = canAskBed
    ? await Promise.all([loadWards(supabase), openStays(supabase)])
    : [[], []];
  const notDone = charges.filter((x) => x.state === "paid");
  const name = new Map(clinicians.map((c) => [c.id, c.name]));
  const supersededBy = new Map(
    notes.filter((n) => n.supersedes_id).map((n) => [n.supersedes_id, n]),
  );
  const myDraft = notes.find((n) => !n.signed_at && n.author_id === member.userId);
  const current = notes.filter((n) => n.signed_at && !supersededBy.get(n.id)?.signed_at);
  const facts = [
    p.sex ? SEX[p.sex as keyof typeof SEX] : null,
    ageText(p.date_of_birth, todayIso(tz)),
  ].filter(Boolean);

  return (
    <>
      <PageHeader
        title={`Visit: ${personName(p)}`}
        description={`${p.patient_number}${facts.length ? ` · ${facts.join(", ")}` : ""} · opened ${formatDateTime(encounter.opened_at, tz)} · ${name.get(encounter.clinician_id) ?? "Former doctor"}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={open ? "brand" : "neutral"}>{open ? "Open" : "Closed"}</Badge>
            <Link
              className={buttonVariants({ variant: "secondary", size: "sm" })}
              href={`/patients/${p.id}`}
            >
              Patient record
            </Link>
          </div>
        }
      />
      <AllergyBanner hasAllergies={p.has_allergies} notes={p.allergy_notes} />
      <div
        className={cn(
          "grid items-start gap-x-6 gap-y-10 xl:grid-cols-[minmax(0,1.6fr)_minmax(20rem,1fr)]",
          p.has_allergies && "mt-6",
        )}
      >
        <div className="flex min-w-0 flex-col gap-10">
          <Section title="Vitals" id="vitals">
            <VitalsTable vitals={vitals} timezone={tz} />
            <PendingRecords table="vitals" label="Vitals waiting to sync" patientId={p.id} />
            {open ? <VitalsForm patientId={p.id} encounterId={id} /> : null}
          </Section>

          {isClinician ? (
            <Section
              title="Clinical notes"
              id="notes"
              description="Signed notes cannot be edited. A correction becomes a new version."
            >
              {current.map((n) => (
                <article
                  key={n.id}
                  className="max-w-3xl rounded-xl border border-border bg-background p-5"
                >
                  <NoteBody note={n} />
                  <p className="mt-3 text-sm text-muted">
                    Version {n.version}, signed by {name.get(n.author_id) ?? "former doctor"} on{" "}
                    {formatDateTime(n.signed_at ?? n.created_at, tz)}
                  </p>
                  {supersededBy.get(n.id) ? (
                    supersededBy.get(n.id)?.author_id === member.userId ? null : (
                      <p className="mt-3 text-sm font-semibold text-ink-soft">
                        {name.get(supersededBy.get(n.id)?.author_id ?? "") ?? "Another doctor"} is
                        correcting this note.
                      </p>
                    )
                  ) : (
                    <div className="mt-3">
                      <ConfirmAction
                        action={amendNote}
                        fields={{ id: n.id }}
                        triggerLabel="Correct this note"
                        title="Correct this signed note?"
                        description="A new draft version starts from this note. The signed version stays in the history."
                        confirmLabel="Start correction"
                        variant="primary"
                      />
                    </div>
                  )}
                </article>
              ))}

              {open || myDraft ? (
                <div className="flex max-w-3xl flex-col gap-3">
                  <ActionForm
                    action={saveNote}
                    resetOnSuccess={false}
                    aria-label={myDraft ? `Draft note, version ${myDraft.version}` : "New note"}
                    className="rounded-xl border border-border bg-background p-5"
                  >
                    <h3 className="text-lg font-bold">
                      {myDraft
                        ? myDraft.supersedes_id
                          ? `Correction draft (version ${myDraft.version})`
                          : "Draft note"
                        : "New note"}
                    </h3>
                    <input type="hidden" name="encounter_id" value={id} />
                    {myDraft ? <input type="hidden" name="note_id" value={myDraft.id} /> : null}
                    {NOTE_FIELDS.filter(
                      // Medicines have their own list; a correction of an old note keeps its text.
                      ([field]) => field !== "prescriptions_text" || myDraft?.prescriptions_text,
                    ).map(([field, label, lines]) => (
                      <FormField key={field} name={field} label={label}>
                        <Textarea rows={lines} defaultValue={myDraft?.[field] ?? ""} />
                      </FormField>
                    ))}
                    <div>
                      <SubmitButton variant="secondary">Save draft</SubmitButton>
                    </div>
                  </ActionForm>
                  {myDraft ? (
                    <div className="flex flex-wrap gap-2">
                      <ConfirmAction
                        action={signNote}
                        fields={{ id: myDraft.id }}
                        triggerLabel="Sign note"
                        triggerVariant="accent"
                        triggerSize="md"
                        title="Sign this note?"
                        description="Save your latest changes first. Once signed, the note cannot be edited; corrections become new versions."
                        confirmLabel="Sign note"
                        variant="primary"
                      />
                      <ConfirmAction
                        action={deleteDraft}
                        fields={{ id: myDraft.id }}
                        triggerLabel="Delete draft"
                        triggerSize="md"
                        title="Delete this draft?"
                        description="Unsigned drafts can be deleted. Signed notes are never deleted."
                        confirmLabel="Delete draft"
                      />
                    </div>
                  ) : null}
                </div>
              ) : current.length === 0 ? (
                <p className="text-muted">No signed notes for this visit.</p>
              ) : null}

              {notes.some((n) => n.supersedes_id) ? (
                <details className="max-w-3xl">
                  <summary className="min-h-11 cursor-pointer content-center font-semibold text-primary">
                    Version history ({notes.length} versions)
                  </summary>
                  <ol className="mt-2 flex flex-col gap-3">
                    {notes.map((n) => (
                      <li key={n.id} className="rounded-xl border border-border bg-surface p-4">
                        <p className="mb-2 text-sm font-semibold">
                          Version {n.version} by {name.get(n.author_id) ?? "former doctor"}:{" "}
                          {n.signed_at ? `signed ${formatDateTime(n.signed_at, tz)}` : "draft"}
                          {supersededBy.get(n.id)
                            ? `, corrected by version ${supersededBy.get(n.id)?.version}`
                            : ""}
                        </p>
                        <NoteBody note={n} />
                      </li>
                    ))}
                  </ol>
                </details>
              ) : null}
            </Section>
          ) : null}

          {isClinician ? (
            <VisitPrescription
              encounterId={id}
              medicines={medicines}
              names={names}
              dispensed={new Map(dispensed.map((d) => [d.item_id, d.state]))}
              open={open}
              stay={stays.length > 0}
              allergies={{ has: p.has_allergies, notes: p.allergy_notes }}
            />
          ) : null}

          {plans.length || (isClinician && open && on.has("treatment_plans")) ? (
            <VisitPlans
              encounterId={id}
              plans={plans}
              choices={
                isClinician && on.has("treatment_plans")
                  ? offers.filter(
                      (s) =>
                        s.kind === "service" || (s.kind === "product" && on.has("product_sales")),
                    )
                  : []
              }
            />
          ) : null}
        </div>
        <div className="flex min-w-0 flex-col gap-10">
          {stays.length || (canAskBed && wards.length) ? (
            <VisitWard
              encounterId={id}
              stays={stays}
              wards={wards}
              free={new Map(freeBeds(wards, taken).map((w) => [w.id, w.beds.length]))}
              canAsk={canAskBed && wards.length > 0}
              timezone={tz}
            />
          ) : null}

          {on.has("lab_tests") || tests.length ? (
            <VisitLab
              encounterId={id}
              tests={tests}
              results={results}
              choices={on.has("lab_tests") ? offers.filter((s) => s.kind === "lab") : []}
              open={open}
              doctor={isClinician}
              mine={encounter.clinician_id === member.userId || !name.has(encounter.clinician_id)}
              timezone={tz}
            />
          ) : null}

          <VisitServices
            encounterId={id}
            open={open}
            services={services}
            choices={offers.filter(
              (s) =>
                s.kind === "service" ||
                (s.kind === "product" && on.has("product_sales")) ||
                // Without the lab, a test is a service like the others.
                (s.kind === "lab" && !on.has("lab_tests")),
            )}
          />

          {isClinician && (open || referrals.length) ? (
            <Section
              title="Referrals"
              id="referrals"
              description="To a colleague here, or a letter to another department or hospital."
            >
              {referrals.map((r) => (
                <article
                  key={r.id}
                  className="flex max-w-3xl flex-col gap-2 rounded-xl border border-border bg-background p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold">
                      To {r.to_doctor ? (name.get(r.to_doctor) ?? "a former doctor") : r.to_place}
                    </h3>
                    {r.to_place ? (
                      <a
                        className={buttonVariants({ variant: "secondary", size: "sm" })}
                        href={`/encounters/${id}/referrals/${r.id}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Print the letter
                        <span className="sr-only"> (opens a new tab)</span>
                      </a>
                    ) : null}
                  </div>
                  <p className="whitespace-pre-line">{r.letter}</p>
                  <p className="text-sm text-muted">
                    {name.get(r.from_doctor) ?? "Former doctor"}, {formatDateTime(r.created_at, tz)}
                  </p>
                </article>
              ))}
              {open ? (
                <details className="max-w-3xl rounded-xl border border-border bg-background px-5 py-2">
                  <summary className="min-h-11 cursor-pointer content-center font-semibold text-primary">
                    Refer this patient
                  </summary>
                  <ActionForm
                    action={referPatient}
                    aria-label="Refer this patient"
                    className="py-3"
                  >
                    <input type="hidden" name="encounter_id" value={id} />
                    <div className="grid gap-4 sm:grid-cols-2">
                      <FormField name="doctor_id" label="Doctor here">
                        <Select defaultValue="">
                          <option value="">Nobody here</option>
                          {clinicians
                            .filter((c) => c.id !== member.userId)
                            .map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                        </Select>
                      </FormField>
                      <FormField name="place" label="Or another department or hospital">
                        <Input autoComplete="off" />
                      </FormField>
                    </div>
                    <FormField
                      name="letter"
                      label="Letter"
                      hint="What you found, what was done and what you ask for."
                      required
                    >
                      <Textarea rows={5} />
                    </FormField>
                    <div>
                      <SubmitButton variant="secondary">Refer</SubmitButton>
                    </div>
                  </ActionForm>
                </details>
              ) : null}
            </Section>
          ) : null}

          {isClinician && open && inWard ? (
            <Alert tone="info" className="max-w-3xl">
              This patient is in a ward or waits for a bed. The visit closes after that.
            </Alert>
          ) : isClinician && open ? (
            <div>
              {notes.some((n) => !n.signed_at) ? (
                <Alert tone="info" className="mb-3 max-w-3xl">
                  Sign or delete draft notes before closing the visit.
                </Alert>
              ) : null}
              {notDone.length ? (
                <div
                  role="note"
                  className="mb-3 rounded-lg bg-warning-subtle px-4 py-3 text-[15px] font-semibold text-warning"
                >
                  Paid and not done yet: {notDone.map((x) => x.description).join(", ")}
                </div>
              ) : null}
              <ConfirmAction
                action={closeVisit}
                fields={{ id, confirmed: notDone.length ? "true" : "false" }}
                triggerLabel="Close visit"
                triggerVariant="primary"
                triggerSize="md"
                title="Close this visit?"
                description={
                  notDone.length
                    ? `The patient paid for this and did not get it: ${notDone.map((x) => x.description).join(", ")}. Ask the cashier for a refund if it will not be done.`
                    : "The patient leaves the queue and the cashier can bill the visit."
                }
                confirmLabel={notDone.length ? "Close anyway" : "Close visit"}
                variant="primary"
              />
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}

function NoteBody({ note }: { note: Note }) {
  const filled = NOTE_FIELDS.filter(([field]) => note[field]);
  if (filled.length === 0) return <p className="text-muted">Empty note.</p>;
  return (
    <dl className="flex flex-col gap-2">
      {filled.map(([field, label]) => (
        <div key={field}>
          <dt className="text-sm font-semibold text-muted">{label}</dt>
          <dd className="whitespace-pre-line">{note[field]}</dd>
        </div>
      ))}
    </dl>
  );
}
