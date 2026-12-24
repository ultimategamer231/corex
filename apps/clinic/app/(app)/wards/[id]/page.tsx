import { formatDateTime } from "@corex/core/dates";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { personName, todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import { TabLinks } from "@corex/ui/components/tab-links";
import { BedDouble, Clock, HeartPulse, LogOut } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type * as React from "react";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { AutoRefresh } from "@/components/auto-refresh";
import { BedSelect } from "@/components/bed-select";
import { AllergyBanner } from "@/components/patient-picker";
import { ageText, loadClinicians, SEX } from "@/lib/clinic";
import { getSettings } from "@/lib/org";
import { loadPatient } from "@/lib/patients";
import { CLINICAL, CLINICIAN, FRONT_DESK, WARDS_VIEW } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import {
  dayOfStay,
  freeBeds,
  LEAVING,
  LEAVING_IDS,
  leavingText,
  loadStay,
  loadWards,
  openStays,
} from "@/lib/wards";
import { giveBed, letGo, movePatient, patientLeft, takeBackWish } from "../actions";
import { setStayDoctor } from "../care-actions";
import { StayCare } from "./care";
import { GoingHome } from "./going-home";

export const metadata: Metadata = { title: "Stay in a ward" };

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; vitals?: string }>;
};

/**
 * One stay. Doctors and nurses see the care, the way home and the bed as three tabs; reception and
 * the Admin see the bed only (CLN-01). Readable with the wards off.
 */
export default async function StayPage({ params, searchParams }: Props) {
  const { supabase, member } = await requireRoles(WARDS_VIEW);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { timezone: tz } = await getSettings();
  const stay = await loadStay(supabase, id);
  if (!stay?.patients) notFound();
  const desk = memberHas(member, FRONT_DESK);
  const doctor = memberHas(member, CLINICIAN);
  const clinical = memberHas(member, CLINICAL);
  const waiting = stay.status === "waiting";
  const inBed = stay.status === "in";
  const query = await searchParams;
  const left = stay.status === "left";
  // Before the bed there is no care to show.
  const tabs = clinical && (inBed || left);
  const tab = !tabs
    ? "all"
    : query.tab === "bed" || query.tab === "home" || query.tab === "care"
      ? query.tab
      : left
        ? "home"
        : "care";
  if (clinical) {
    const logged = await supabase.rpc("log_view", { p_table_name: "admissions", p_record_id: id });
    if (logged.error) throw new Error(logged.error.message);
  }
  const [patient, clinicians, details, wards, others, bills] = await Promise.all([
    loadPatient(supabase, stay.patient_id),
    loadClinicians(supabase),
    clinical
      ? supabase.from("admission_details").select("reason").eq("id", id).maybeSingle().then(rows)
      : null,
    desk && (waiting || inBed) ? loadWards(supabase) : [],
    desk && (waiting || inBed) ? openStays(supabase) : [],
    tab === "home" || (inBed && stay.leaving)
      ? supabase.rpc("open_bills", { p_patient_ids: [stay.patient_id] }).then(rows)
      : [],
  ]);
  const name = personName(stay.patients);
  const today = todayIso(tz);
  const age = ageText(stay.patients.date_of_birth, today);
  const free = freeBeds(wards, others, stay.ward_id);
  const doctorName = clinicians.find((c) => c.id === stay.doctor_id)?.name ?? "Former doctor";
  const where = stay.bed
    ? `Bed ${stay.bed.name}, ${stay.bed.wards?.name ?? ""}, day ${dayOfStay(stay.admitted_at ?? "", today, tz)}`
    : waiting
      ? `Waiting for a bed, ${stay.wards?.name ?? ""}`
      : stay.status === "left"
        ? `This stay is over, ${leavingText(stay.leaving, true).toLowerCase()}`
        : "The bed was not needed";
  const stayPanel = (
    <Panel id="stay" title="The stay">
      <dl className="-my-3 flex flex-col divide-y divide-border">
        <Fact label="Patient">
          <Link
            className="-my-2.5 inline-flex min-h-11 min-w-11 items-center justify-end py-2.5 text-primary underline"
            href={`/patients/${stay.patient_id}`}
          >
            {stay.patients.patient_number}
          </Link>
          {age ? <span className="block font-normal text-muted">{age}</span> : null}
        </Fact>
        <Fact label="Doctor">{doctorName}</Fact>
        {clinical ? <Fact label="Why">{details?.reason ?? "-"}</Fact> : null}
        <Fact label="Asked for a bed">{formatDateTime(stay.asked_at, tz)}</Fact>
        {stay.admitted_at ? (
          <Fact label="In bed since">{formatDateTime(stay.admitted_at, tz)}</Fact>
        ) : null}
        {stay.left_at ? (
          <>
            <Fact label="Left">{formatDateTime(stay.left_at, tz)}</Fact>
            <Fact label="How">{leavingText(stay.leaving, true)}</Fact>
          </>
        ) : null}
      </dl>
      {doctor && (waiting || inBed) && clinicians.length > 1 ? (
        <ActionForm
          action={setStayDoctor}
          aria-label="Another doctor"
          className="border-t border-border pt-4"
        >
          <input type="hidden" name="admission_id" value={id} />
          <FormField
            name="doctor_id"
            label="Hand the patient to another doctor"
            hint="The visit and new lab results go to this doctor too."
          >
            <Select defaultValue="">
              <option value="">Choose a doctor</option>
              {clinicians
                .filter((c) => c.id !== stay.doctor_id)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </Select>
          </FormField>
          <div>
            <SubmitButton size="sm" variant="secondary">
              Hand over
            </SubmitButton>
          </div>
        </ActionForm>
      ) : null}
    </Panel>
  );
  const bedsPanel = stay.bed_stays.length ? (
    <Panel id="beds" title="Beds">
      <ol className="-my-3 flex flex-col divide-y divide-border">
        {stay.bed_stays.map((b) => (
          <li key={b.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
            <div className="min-w-0">
              <p className="font-semibold">
                {b.beds?.name}, {b.beds?.wards?.name}
              </p>
              <p className="text-sm text-muted">
                {formatDateTime(b.from_at, tz)}
                {b.until_at ? ` to ${formatDateTime(b.until_at, tz)}` : ""}
              </p>
              {b.move_reason ? (
                <p className="text-[15px] text-ink-soft">Moved: {b.move_reason}</p>
              ) : null}
            </div>
            {b.until_at ? null : <Badge variant="brand">Here now</Badge>}
          </li>
        ))}
      </ol>
    </Panel>
  ) : null;
  const givePanel = waiting ? (
    <Panel id="give" title="Choose a bed" caption={`Asked for: ${stay.wards?.name ?? "a ward"}`}>
      {!desk ? (
        <p className="flex items-center gap-2 text-muted">
          <Clock aria-hidden="true" className="size-5" />
          The front desk chooses the bed.
        </p>
      ) : free.length === 0 ? (
        <p className="font-semibold text-warning">No bed is free and clean now.</p>
      ) : (
        <ActionForm action={giveBed} aria-label="Choose a bed">
          <input type="hidden" name="id" value={id} />
          <FormField name="bed_id" label="Bed" required>
            <BedSelect wards={free} />
          </FormField>
          <div>
            <SubmitButton variant="accent" pendingLabel="Saving...">
              Give this bed
            </SubmitButton>
          </div>
        </ActionForm>
      )}
      {clinical ? (
        <div className="border-t border-border pt-4">
          <ConfirmAction
            action={takeBackWish}
            fields={{ id }}
            triggerLabel="No bed needed"
            title={`${name} needs no bed?`}
            description="The patient is taken off the list. The visit stays open."
            confirmLabel="Take off the list"
            reasonLabel="Why"
          />
        </div>
      ) : null}
    </Panel>
  ) : null;
  const leavingPanel = inBed ? (
    <Panel
      id="leaving"
      title="Leaving"
      caption={
        stay.leaving
          ? undefined
          : "A doctor says first that the patient may leave. The front desk frees the bed."
      }
    >
      {stay.leaving ? (
        <>
          <p>
            <Badge variant="info" className="[&_svg]:size-3.5">
              <LogOut aria-hidden="true" />
              {leavingText(stay.leaving)}
            </Badge>
          </p>
          <p className="text-ink-soft">
            {bills.length
              ? "A bill is still open. Send the family to the cashier. An open bill never keeps a patient in bed."
              : "Every bill is paid."}
          </p>
          <div className="flex flex-wrap gap-2">
            {desk ? (
              <ConfirmAction
                action={patientLeft}
                fields={{ id }}
                triggerLabel="The patient has left"
                triggerVariant="accent"
                triggerSize="md"
                title={`Has ${name} left?`}
                description={`Bed ${stay.bed?.name ?? ""} is marked for cleaning. The doctor can then close the visit.`}
                confirmLabel="Yes, the bed is empty"
                variant="primary"
              />
            ) : null}
            {doctor ? (
              <ActionForm action={letGo} aria-label="Keep the patient">
                <input type="hidden" name="id" value={id} />
                <input type="hidden" name="how" value="stays" />
                <SubmitButton variant="secondary" pendingLabel="Saving...">
                  Not yet, the patient stays
                </SubmitButton>
              </ActionForm>
            ) : null}
          </div>
        </>
      ) : clinical ? (
        <ActionForm action={letGo} aria-label="How is the patient leaving?">
          <input type="hidden" name="id" value={id} />
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 font-semibold">How is the patient leaving?</legend>
            {LEAVING_IDS
              // A nurse only writes down that somebody walks out.
              .filter((how) => doctor || how === "against_advice")
              .map((how) => (
                <label
                  key={how}
                  className="flex min-h-11 cursor-pointer items-center gap-3 self-start"
                >
                  <input
                    type="radio"
                    name="how"
                    value={how}
                    required
                    className="size-5 accent-primary"
                  />
                  <span>{LEAVING[how]}</span>
                </label>
              ))}
          </fieldset>
          <div>
            <SubmitButton pendingLabel="Saving...">Save</SubmitButton>
          </div>
        </ActionForm>
      ) : (
        <p className="text-muted">No doctor has said so yet.</p>
      )}
    </Panel>
  ) : null;
  const movePanel =
    inBed && desk ? (
      <Panel id="move" title="Move to another bed">
        {free.length === 0 ? (
          <p className="text-muted">No other bed is free and clean now.</p>
        ) : (
          <ActionForm action={movePatient} aria-label="Move to another bed">
            <input type="hidden" name="id" value={id} />
            <FormField name="bed_id" label="New bed" required>
              <BedSelect wards={free} />
            </FormField>
            <FormField
              name="reason"
              label="Why"
              hint="Reception reads this too, so nothing medical."
            >
              <Input autoComplete="off" maxLength={200} />
            </FormField>
            <div>
              <SubmitButton variant="secondary" pendingLabel="Moving...">
                Move the patient
              </SubmitButton>
            </div>
          </ActionForm>
        )}
      </Panel>
    ) : null;
  const sex = patient?.sex ? SEX[patient.sex as keyof typeof SEX] : null;
  const about = tabs ? [where, stay.patients.patient_number, sex, age, doctorName] : [where];
  return (
    <>
      {/* A half-written note or summary is not lost: only the server's part is loaded again. */}
      <AutoRefresh seconds={60} />
      <PageHeader
        title={name}
        description={about.filter(Boolean).join(", ")}
        actions={
          <>
            <Link className={buttonVariants({ variant: "secondary" })} href="/wards">
              <BedDouble aria-hidden="true" />
              All beds
            </Link>
            {clinical ? (
              <Link
                className={buttonVariants({ variant: "secondary" })}
                href={`/encounters/${stay.encounter_id}`}
              >
                Open the visit
              </Link>
            ) : null}
            {tabs && inBed ? (
              <Link
                className={buttonVariants({ variant: "accent" })}
                href={`/wards/${id}?vitals=1#vitals`}
              >
                <HeartPulse aria-hidden="true" />
                Record vital signs
              </Link>
            ) : null}
          </>
        }
      />
      {tabs ? (
        <TabLinks
          label="Stay"
          className="mb-6"
          tabs={(
            [
              ["care", "Care"],
              ["home", left ? "How it ended" : "Going home"],
              ["bed", "The bed"],
            ] as const
          ).map(([key, label]) => ({
            href: `/wards/${id}?tab=${key}`,
            label,
            active: tab === key,
          }))}
        />
      ) : null}
      {clinical && patient?.has_allergies ? (
        <div className="mb-6">
          <AllergyBanner hasAllergies={patient.has_allergies} notes={patient.allergy_notes} />
        </div>
      ) : null}
      {tab === "care" ? (
        <StayCare
          db={supabase}
          stay={stay}
          doctor={doctor}
          me={member.userId}
          today={today}
          timezone={tz}
          recording={query.vitals === "1"}
        />
      ) : tab === "home" ? (
        <GoingHome
          db={supabase}
          stay={stay}
          doctor={doctor}
          billOpen={bills.length > 0}
          clinicians={clinicians}
          today={today}
          timezone={tz}
        >
          {leavingPanel}
        </GoingHome>
      ) : (
        <div className="grid items-start gap-6 xl:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-6">
            {stayPanel}
            {bedsPanel}
          </div>
          <div className="flex min-w-0 flex-col gap-6">
            {givePanel}
            {tab === "all" ? leavingPanel : null}
            {movePanel}
          </div>
        </div>
      )}
    </>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <dt className="shrink-0 text-ink-soft">{label}</dt>
      <dd className="min-w-0 text-right font-semibold break-words">{children}</dd>
    </div>
  );
}
