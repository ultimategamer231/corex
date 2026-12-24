import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { PageHeader } from "@corex/ui/components/page-header";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { AllergyBanner } from "@/components/patient-picker";
import { Section } from "@corex/product/components/section";
import { PendingRecords } from "@/components/pending";
import { VitalsForm } from "@/components/vitals-form";
import { VitalsTable } from "@/components/vitals-table";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { ageText, loadClinicians, SEX, shortName, timeOf } from "@/lib/clinic";
import { currentRequest, loadFees, nowState } from "@/lib/front-desk";
import { personName, todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { getSettings } from "@/lib/org";
import { rows } from "@corex/product/queries";
import { CLINICAL, CLINICIAN, FRONT_DESK } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { sendToDoctor, setEmergency, setQueueStatus, startVisit } from "../actions";

export const metadata: Metadata = { title: "Intake" };

/** One patient in the queue: where they are, vital signs for clinical staff, and what is next. */
export default async function QueueEntryPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase, member } = await requireRoles(FRONT_DESK);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const settings = await getSettings();
  const tz = settings.timezone;
  const entry = await supabase
    .from("queue_entries")
    .select(
      "id, arrived_at, status, encounter_id, emergency_at, vitals_at, doctor_requests(id, doctor_id, answer, note, asked_at), patients(id, patient_number, first_name, middle_name, last_name, sex, date_of_birth, has_allergies, allergy_notes)",
    )
    .eq("id", id)
    .maybeSingle()
    .then(rows);
  const p = entry?.patients;
  if (!entry || !p) notFound();
  const clinical = memberHas(member, CLINICAL);
  if (clinical) {
    const logged = await supabase.rpc("log_view", { p_table_name: "patients", p_record_id: p.id });
    if (logged.error) throw new Error(logged.error.message);
  }
  const vitals = clinical
    ? await supabase
        .from("vitals")
        .select(
          "id, recorded_at, temperature_c, pulse_bpm, bp_systolic, bp_diastolic, resp_rate, spo2, weight_kg, height_cm",
        )
        .eq("patient_id", p.id)
        .gte("recorded_at", new Date(Date.parse(entry.arrived_at) - 3_600_000).toISOString())
        .order("recorded_at", { ascending: false })
        .then(rows)
    : [];
  const [fees, clinicians] = await Promise.all([loadFees(supabase), loadClinicians(supabase)]);
  const fee = fees.get(id);
  const s = nowState(entry, fee);
  const { open } = currentRequest(entry.doctor_requests);
  const isDoctor = memberHas(member, CLINICIAN);
  // Still in the waiting room: everything about who sees them can change.
  const waiting = !entry.encounter_id && entry.status !== "done";
  const doctorName = open
    ? shortName(clinicians.find((c) => c.id === open.doctor_id)?.name ?? "Former doctor")
    : null;
  const facts = [
    p.sex ? SEX[p.sex as keyof typeof SEX] : null,
    ageText(p.date_of_birth, todayIso(tz)),
  ].filter(Boolean);

  return (
    <>
      <PageHeader
        title={personName(p)}
        description={`${p.patient_number}${facts.length ? ` · ${facts.join(", ")}` : ""} · arrived ${timeOf(entry.arrived_at, tz)}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {entry.emergency_at ? <Badge variant="danger">Emergency</Badge> : null}
            <Badge variant={s.variant}>{s.label}</Badge>
          </div>
        }
      />
      <div className="flex flex-col gap-10">
        <AllergyBanner hasAllergies={p.has_allergies} notes={p.allergy_notes} />
        {waiting ? (
          <p className="max-w-3xl text-ink-soft">
            {fee
              ? `Consultation ${fee.text} ${fee.billed ? "is at the cashier" : "is not paid yet"}. An emergency does not have to wait for it.`
              : open
                ? `${doctorName}: ${open.answer === "accepted" ? "accepted" : "waiting for an answer"}.`
                : "No doctor has this patient yet."}
          </p>
        ) : null}
        <div className="flex flex-wrap items-start gap-2">
          {waiting && !fee && isDoctor && (!open || open.doctor_id === member.userId) ? (
            <ActionForm action={startVisit} aria-label="Start visit">
              <input type="hidden" name="id" value={id} />
              <SubmitButton variant="accent" size="sm" pendingLabel="Opening...">
                Start visit
              </SubmitButton>
            </ActionForm>
          ) : null}
          {waiting && !fee && isDoctor && open && open.doctor_id !== member.userId ? (
            <ConfirmAction
              action={sendToDoctor}
              fields={{ id, doctor_id: member.userId }}
              triggerLabel="Take this patient"
              title={`Take this patient from ${doctorName}?`}
              description="The patient moves to your list."
              confirmLabel="Take this patient"
              variant="primary"
            />
          ) : null}
          {waiting && !fee ? (
            <Link
              className={buttonVariants({
                variant: open || isDoctor ? "secondary" : "accent",
                size: "sm",
              })}
              href={`/queue?send=${id}#send`}
            >
              {open ? "Send to another doctor" : "Send to a doctor"}
            </Link>
          ) : null}
          {waiting && entry.status === "waiting" && !entry.vitals_at ? (
            <ConfirmAction
              action={setQueueStatus}
              fields={{ id, status: "with_nurse" }}
              triggerLabel="Send to nurse"
              title="Send to the nurse?"
              description="The patient is marked as with the nurse for vital signs."
              confirmLabel="Send to nurse"
              variant="primary"
            />
          ) : null}
          {waiting ? (
            <ConfirmAction
              action={setEmergency}
              fields={{ id, on: String(!entry.emergency_at) }}
              triggerLabel={entry.emergency_at ? "Not an emergency" : "Mark as an emergency"}
              title={entry.emergency_at ? "Not an emergency after all?" : "Mark as an emergency?"}
              description={
                entry.emergency_at
                  ? "The patient waits in the normal order again. Your name is kept with the change."
                  : "The patient is seen first and does not pay first. Your name is kept with the change."
              }
              confirmLabel={entry.emergency_at ? "Not an emergency" : "Mark as an emergency"}
              variant={entry.emergency_at ? "primary" : "danger"}
            />
          ) : null}
          <Link
            className={buttonVariants({ variant: "secondary", size: "sm" })}
            href={`/patients/${p.id}`}
          >
            Patient record
          </Link>
          {waiting ? (
            <ConfirmAction
              action={setQueueStatus}
              fields={{ id, status: "done" }}
              triggerLabel="Left without being seen"
              title="Did the patient leave?"
              description="The patient is taken out of the queue and owes no consultation fee."
              confirmLabel="Yes, the patient left"
            />
          ) : null}
          {entry.encounter_id && clinical ? (
            <Link
              className={buttonVariants({ variant: "primary", size: "sm" })}
              href={`/encounters/${entry.encounter_id}`}
            >
              Open visit
            </Link>
          ) : null}
        </div>
        {clinical ? (
          <Section
            title="Vital signs"
            id="vitals"
            description="They are added to the visit when the doctor opens it."
          >
            <VitalsTable vitals={vitals} timezone={tz} />
            <PendingRecords table="vitals" label="Vitals waiting to sync" patientId={p.id} />
            {entry.status !== "done" ? (
              <VitalsForm patientId={p.id} encounterId={entry.encounter_id ?? undefined} />
            ) : null}
          </Section>
        ) : null}
      </div>
    </>
  );
}
