import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { Initials } from "@corex/ui/components/initials";
import { PageHeader } from "@corex/ui/components/page-header";
import { Check, Siren } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { AutoRefresh } from "@/components/auto-refresh";
import { ageText, loadClinicians, SEX, shortName, timeOf } from "@/lib/clinic";
import { byUrgency, currentRequest, loadFees, nowState } from "@/lib/front-desk";
import { personName, todayIso } from "@corex/product/format";
import { getSettings } from "@/lib/org";
import { rows } from "@corex/product/queries";
import { CLINICIAN } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import type { ClinicDb } from "@/lib/supabase";
import { openStays } from "@/lib/wards";
import { answerRequest, sendToDoctor, startVisit } from "../queue/actions";

export const metadata: Metadata = { title: "My patients" };

const link =
  "-my-2.5 py-2.5 inline-flex min-h-11 items-center font-semibold text-primary underline";

async function loadEntries(db: ClinicDb) {
  const entries = await db
    .from("queue_entries")
    .select(
      "id, arrived_at, status, encounter_id, emergency_at, vitals_at, patients(id, patient_number, first_name, middle_name, last_name, sex, date_of_birth, has_allergies, allergy_notes), encounters(id, clinician_id, opened_at), doctor_requests(id, doctor_id, answer, note, asked_at), referrals(from_doctor, letter)",
    )
    .neq("status", "done")
    .order("arrived_at")
    .limit(300)
    .then(rows);
  return byUrgency(entries).map((e) => ({ ...e, open: currentRequest(e.doctor_requests).open }));
}
type Entry = Awaited<ReturnType<typeof loadEntries>>[number];

/** The doctor's own list: who was sent to them, who is next, and whose visit is open. */
export default async function MyPatientsPage() {
  const { supabase, member } = await requireRoles(CLINICIAN);
  const { timezone: tz } = await getSettings();
  const today = todayIso(tz);
  const [entries, fees, clinicians, visits, stays] = await Promise.all([
    loadEntries(supabase),
    loadFees(supabase),
    loadClinicians(supabase),
    supabase
      .from("encounters")
      .select("id, opened_at, patients(id, patient_number, first_name, middle_name, last_name)")
      .eq("clinician_id", member.userId)
      .eq("status", "open")
      .order("opened_at", { ascending: false })
      .limit(50)
      .then(rows),
    openStays(supabase),
  ]);
  const ward = new Map(stays.map((s) => [s.encounter_id, s]));
  const doctor = new Map(clinicians.map((c) => [c.id, c.name]));
  const waiting = entries.filter((e) => !e.encounter_id);
  const mine = (answer: string) =>
    waiting.filter((e) => e.open?.doctor_id === member.userId && e.open.answer === answer);
  const asked = mine("waiting");
  const next = mine("accepted");
  const free = waiting.filter((e) => !e.open);

  const who = (e: Entry) => {
    const p = e.patients;
    const fee = fees.get(e.id);
    const now = nowState(e, fee);
    const name = p ? personName(p) : "Patient";
    return (
      <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
        <Initials name={name} className="mt-1" />
        <div className="min-w-0">
          <Link className={link} href={`/queue/${e.id}`}>
            {name}
          </Link>
          <p className="text-sm text-muted">
            {[
              p?.patient_number,
              p?.sex ? SEX[p.sex as keyof typeof SEX] : null,
              ageText(p?.date_of_birth ?? null, today),
              `arrived ${timeOf(e.arrived_at, tz)}`,
            ]
              .filter(Boolean)
              .join(", ")}
          </p>
          <span className="mt-1 flex flex-wrap gap-1.5">
            {e.emergency_at ? (
              <Badge variant="danger" className="[&_svg]:size-3.5">
                <Siren aria-hidden="true" />
                Emergency
              </Badge>
            ) : null}
            <Badge variant={now.variant}>{now.label}</Badge>
          </span>
          {p?.has_allergies ? (
            <p className="mt-1 text-sm font-semibold text-danger">Allergies: {p.allergy_notes}</p>
          ) : null}
          {e.referrals ? (
            <p className="mt-2 rounded-lg bg-surface-muted px-3 py-2 text-[15px] whitespace-pre-line text-ink-soft">
              <span className="font-semibold text-ink">
                Referred by {shortName(doctor.get(e.referrals.from_doctor) ?? "a doctor")}:
              </span>{" "}
              {e.referrals.letter}
            </p>
          ) : null}
        </div>
      </div>
    );
  };

  const list = (items: Entry[], buttons: (e: Entry) => React.ReactNode) => (
    <ul className="-my-3 flex flex-col divide-y divide-border">
      {items.map((e) => (
        <li key={e.id} className="flex flex-wrap items-center gap-3 py-3">
          {who(e)}
          <div className="flex flex-wrap gap-2">{buttons(e)}</div>
        </li>
      ))}
    </ul>
  );

  return (
    <>
      <AutoRefresh />
      <PageHeader
        title="My patients"
        description="Who was sent to you, who is next, and whose visit is open."
      />
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Panel id="asked" title="Sent to you" caption="The front desk waits for your answer.">
          {asked.length === 0 ? (
            <p className="text-muted">Nobody is waiting for your answer.</p>
          ) : (
            list(asked, (e) => (
              <>
                <ActionForm
                  action={answerRequest}
                  aria-label={`Accept ${e.patients ? personName(e.patients) : "patient"}`}
                >
                  <input type="hidden" name="id" value={e.open?.id ?? ""} />
                  <input type="hidden" name="accept" value="yes" />
                  <SubmitButton size="sm" pendingLabel="Accepting...">
                    <Check aria-hidden="true" />
                    Accept
                  </SubmitButton>
                </ActionForm>
                <Decline id={e.open?.id ?? ""} label="I cannot" />
              </>
            ))
          )}
        </Panel>

        <Panel id="next" title="Waiting for you" caption="In the order they are seen.">
          {next.length === 0 ? (
            <p className="text-muted">Nobody is waiting for you.</p>
          ) : (
            list(next, (e) => (
              <>
                {fees.has(e.id) ? (
                  <p className="text-sm text-ink-soft">
                    Consultation {fees.get(e.id)?.text} not paid
                  </p>
                ) : (
                  <ActionForm
                    action={startVisit}
                    aria-label={`Start visit for ${e.patients ? personName(e.patients) : "patient"}`}
                  >
                    <input type="hidden" name="id" value={e.id} />
                    <SubmitButton size="sm" pendingLabel="Opening...">
                      Start visit
                    </SubmitButton>
                  </ActionForm>
                )}
                <Decline id={e.open?.id ?? ""} label="Hand back" />
              </>
            ))
          )}
        </Panel>

        <Panel id="open" title="Your open visits">
          {visits.length === 0 ? (
            <p className="text-muted">You have no open visit.</p>
          ) : (
            <ul className="-my-3 flex flex-col divide-y divide-border">
              {visits.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-semibold">{v.patients ? personName(v.patients) : ""}</p>
                    <p className="text-sm text-muted">
                      {v.patients?.patient_number},{" "}
                      {ward.has(v.id)
                        ? bedText(ward.get(v.id)?.bed?.name)
                        : `since ${timeOf(v.opened_at, tz)}`}
                    </p>
                  </div>
                  <Link
                    className={buttonVariants({ variant: "primary", size: "sm" })}
                    href={`/encounters/${v.id}`}
                  >
                    Open visit
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel id="free" title="No doctor yet" caption="You can take one of these patients.">
          {free.length === 0 ? (
            <p className="text-muted">Everybody has a doctor.</p>
          ) : (
            list(free, (e) =>
              fees.has(e.id) ? null : (
                <ActionForm
                  action={sendToDoctor}
                  aria-label={`Take ${e.patients ? personName(e.patients) : "patient"}`}
                >
                  <input type="hidden" name="id" value={e.id} />
                  <input type="hidden" name="doctor_id" value={member.userId} />
                  <SubmitButton size="sm" variant="secondary" pendingLabel="Taking...">
                    Take this patient
                  </SubmitButton>
                </ActionForm>
              ),
            )
          )}
        </Panel>
      </div>
    </>
  );
}

function Decline({ id, label }: { id: string; label: string }) {
  return (
    <ConfirmAction
      action={answerRequest}
      fields={{ id, accept: "no" }}
      triggerLabel={label}
      title="Give this patient back to the front desk?"
      description="The front desk sees it at once and asks another doctor. Write nothing medical here."
      reasonLabel="A few words for the front desk"
      reasonRequired={false}
      confirmLabel="Give back"
      variant="primary"
    />
  );
}

const bedText = (bed: string | undefined) => (bed ? `bed ${bed}` : "waiting for a bed");
