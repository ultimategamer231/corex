import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { CardList, CardListItem } from "@corex/ui/components/card-list";
import { Panel } from "@corex/ui/components/dashboard";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Initials } from "@corex/ui/components/initials";
import { PageHeader } from "@corex/ui/components/page-header";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { cn } from "@corex/ui/lib/utils";
import {
  CalendarPlus,
  Check,
  Clock,
  HeartPulse,
  ListOrdered,
  Siren,
  Stethoscope,
  UserPlus,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { AutoRefresh } from "@/components/auto-refresh";
import { AllergyBanner, ChosenPatient, PatientPicker } from "@/components/patient-picker";
import { ScanCard } from "@/components/scan-card";
import { SendForm } from "@/components/send-form";
import { ageText, dayBounds, loadClinicians, shortName, timeOf } from "@/lib/clinic";
import { getFeatures } from "@/lib/feature-state";
import {
  byUrgency,
  currentRequest,
  type Fee,
  loadDoctors,
  loadFees,
  loadText,
  type NowState,
  nowState,
} from "@/lib/front-desk";
import { longDay, personName, todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { getSettings } from "@/lib/org";
import { loadPatient } from "@/lib/patients";
import { rows } from "@corex/product/queries";
import { FRONT_DESK } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { addWalkIn } from "./actions";

export const metadata: Metadata = { title: "Front desk" };

type Props = { searchParams: Promise<{ patient?: string; q?: string; send?: string }> };

const link = "inline-flex min-h-11 items-center font-semibold text-primary underline";

const NOW_ICON: Record<string, React.ReactElement> = {
  Waiting: <Clock />,
  "With nurse": <HeartPulse />,
  "Seen by nurse": <Check />,
  "Pay first": <Wallet />,
  "With doctor": <Stethoscope />,
};

function NowBadge({ now }: { now: NowState }) {
  return (
    <Badge variant={now.variant} className="[&_svg]:size-3.5">
      {NOW_ICON[now.label]}
      {now.label}
    </Badge>
  );
}

/**
 * Everybody who is here: who waits, what they wait for and which doctor has them
 * (docs/clinic-plan.md, H2). One patient at a time is sent to a doctor on the right.
 */
export default async function FrontDeskPage({ searchParams }: Props) {
  const { supabase } = await requireRoles(FRONT_DESK);
  const settings = await getSettings();
  const tz = settings.timezone;
  const params = await searchParams;
  const today = todayIso(tz);
  const bounds = dayBounds(today, tz);
  const [entries, chosen, clinicians, doctors, fees, features] = await Promise.all([
    supabase
      .from("queue_entries")
      .select(
        "id, arrived_at, status, encounter_id, emergency_at, vitals_at, referral_id, patients(id, patient_number, first_name, middle_name, last_name, date_of_birth, has_allergies), encounters(clinician_id), doctor_requests(id, doctor_id, answer, note, asked_at)",
      )
      .or(`status.neq.done,arrived_at.gte."${bounds.start}"`)
      .order("arrived_at")
      .limit(300)
      .then(rows),
    isUuid(params.patient) ? loadPatient(supabase, params.patient) : Promise.resolve(null),
    loadClinicians(supabase),
    loadDoctors(supabase),
    loadFees(supabase),
    getFeatures(),
  ]);
  const doctorName = new Map(clinicians.map((c) => [c.id, c.name]));
  const nameOf = (id: string) => shortName(doctorName.get(id) ?? "Former doctor");
  const active = byUrgency(entries.filter((e) => e.status !== "done")).map((e) => {
    const fee = fees.get(e.id);
    return { ...e, fee, now: nowState(e, fee), request: currentRequest(e.doctor_requests) };
  });
  const done = entries.filter((e) => e.status === "done");
  // The patient chosen in the list, or the first one no doctor has yet.
  const canSend = (e: (typeof active)[number]) => !e.encounter_id && !e.fee;
  const sending =
    active.find((e) => e.id === params.send && canSend(e)) ??
    active.find((e) => canSend(e) && !e.request.open);
  const choices = doctors.map((d) => ({ id: d.id, name: d.name, detail: loadText(d) }));

  const doctorCell = (e: (typeof active)[number]) => {
    if (e.encounter_id)
      return (
        <DoctorState name={nameOf(e.encounters?.clinician_id ?? "")} detail="The visit is open" />
      );
    if (e.fee) return <FeeText fee={e.fee} />;
    const { open, declined } = e.request;
    if (open)
      return (
        <DoctorState
          name={nameOf(open.doctor_id)}
          detail={open.answer === "accepted" ? "Accepted" : "Waiting for an answer"}
        />
      );
    const selected = e.id === sending?.id;
    return (
      <div className="flex flex-col items-start gap-1.5 py-1">
        {declined ? (
          <span className="text-sm text-danger">
            {nameOf(declined.doctor_id)} cannot{declined.note ? `: ${declined.note}` : " now"}
          </span>
        ) : null}
        <Link
          className={buttonVariants({ variant: selected ? "primary" : "secondary", size: "sm" })}
          href={`/queue?send=${e.id}#send`}
          aria-current={selected ? "true" : undefined}
        >
          Send
          <span className="sr-only"> {e.patients ? personName(e.patients) : ""} to a doctor</span>
        </Link>
      </div>
    );
  };

  return (
    <>
      <AutoRefresh />
      <PageHeader
        title="Front desk"
        description={`${longDay(today)}, ${timeOf(new Date(), tz)}`}
        actions={
          <>
            {features.on.has("patient_cards") ? <ScanCard to="queue" /> : null}
            <Link className={buttonVariants({ variant: "secondary" })} href="/appointments/new">
              <CalendarPlus aria-hidden="true" />
              Book a visit
            </Link>
            <Link className={buttonVariants({ variant: "accent" })} href="/patients/new">
              <UserPlus aria-hidden="true" />
              Register a patient
            </Link>
          </>
        }
      />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
        <Panel
          id="active"
          title="Waiting and being seen"
          caption={`${active.length} ${active.length === 1 ? "patient" : "patients"}`}
        >
          {active.length === 0 ? (
            <EmptyState
              icon={<ListOrdered />}
              title="No one is waiting"
              description="Check in an appointment, or add a patient who walked in."
            />
          ) : (
            <>
              <CardList label="Patients in the queue">
                {active.map((e) => (
                  <CardListItem
                    key={e.id}
                    title={
                      <Link className={link} href={`/queue/${e.id}`}>
                        {e.patients ? personName(e.patients) : "Patient"}
                      </Link>
                    }
                    badge={<NowBadge now={e.now} />}
                  >
                    <span className="basis-full">
                      {e.patients?.patient_number}, arrived {timeOf(e.arrived_at, tz)}
                    </span>
                    <Marks
                      emergency={Boolean(e.emergency_at)}
                      allergies={e.patients?.has_allergies}
                    />
                    <div className="basis-full text-[15px]">{doctorCell(e)}</div>
                  </CardListItem>
                ))}
              </CardList>
              <TableScroll label="Patients in the queue" className="hidden md:block">
                <Table>
                  <thead>
                    <tr>
                      <Th>Patient</Th>
                      <Th>Arrived</Th>
                      <Th>Now</Th>
                      <Th>Doctor</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {active.map((e) => {
                      const name = e.patients ? personName(e.patients) : "Patient";
                      return (
                        <tr
                          key={e.id}
                          className={cn(e.id === sending?.id && params.send && "bg-tint")}
                        >
                          <Td>
                            <div className="flex items-center gap-3">
                              {/* The doctor column needs the room on a laptop. */}
                              <span className="hidden 2xl:block">
                                <Initials name={name} />
                              </span>
                              <div className="min-w-0">
                                <Link
                                  className={cn(link, "-my-2.5 py-2.5")}
                                  href={`/queue/${e.id}`}
                                >
                                  {name}
                                </Link>
                                <p className="text-sm text-muted">
                                  <span className="whitespace-nowrap">
                                    {e.patients?.patient_number}
                                  </span>{" "}
                                  <span className="whitespace-nowrap">
                                    {ageText(e.patients?.date_of_birth ?? null, today)}
                                  </span>
                                </p>
                                <Marks
                                  emergency={Boolean(e.emergency_at)}
                                  allergies={e.patients?.has_allergies}
                                />
                              </div>
                            </div>
                          </Td>
                          <Td className="whitespace-nowrap">{timeOf(e.arrived_at, tz)}</Td>
                          <Td>
                            <NowBadge now={e.now} />
                          </Td>
                          <Td>{doctorCell(e)}</Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              </TableScroll>
            </>
          )}
          {done.length ? (
            <details>
              <summary className="min-h-11 cursor-pointer content-center font-semibold text-primary">
                Left today ({done.length})
              </summary>
              <ul className="flex flex-col divide-y divide-border-subtle">
                {done.map((e) => (
                  <li key={e.id} className="flex flex-wrap justify-between gap-2 py-2.5">
                    <span className="font-semibold">
                      {e.patients ? personName(e.patients) : ""}
                    </span>
                    <span className="text-sm text-muted">
                      {e.encounter_id ? "Seen" : "Left without being seen"}, arrived{" "}
                      {timeOf(e.arrived_at, tz)}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </Panel>

        <div className="flex min-w-0 flex-col gap-6">
          {sending?.patients ? (
            <div id="send" className="scroll-mt-24">
              <Panel
                id="send-title"
                title={
                  sending.request.open
                    ? `${personName(sending.patients)} is with ${nameOf(sending.request.open.doctor_id)}`
                    : `Send ${personName(sending.patients)} to a doctor`
                }
              >
                {choices.length === 0 ? (
                  <p className="text-muted">No doctor has an account yet.</p>
                ) : sending.request.open ? (
                  <>
                    <p className="text-ink-soft">
                      {sending.request.open.answer === "accepted"
                        ? "The doctor accepted."
                        : "Sent. The answer appears in the list."}
                    </p>
                    <details>
                      <summary className="min-h-11 cursor-pointer content-center font-semibold text-primary">
                        Choose another doctor
                      </summary>
                      <div className="pt-2">
                        <SendForm
                          key={`${sending.id}-${sending.request.open.doctor_id}`}
                          entryId={sending.id}
                          doctors={choices}
                          current={sending.request.open.doctor_id}
                        />
                      </div>
                    </details>
                  </>
                ) : (
                  <>
                    <SendForm key={sending.id} entryId={sending.id} doctors={choices} />
                    <p className="text-sm text-muted">
                      The doctor accepts or declines on their own screen.
                    </p>
                  </>
                )}
              </Panel>
            </div>
          ) : null}

          <div id="walk-in" className="scroll-mt-24">
            <Panel
              id="walk-in-title"
              title="Add a patient who walked in"
              caption="Patients with an appointment join when you check them in."
            >
              {chosen ? (
                <>
                  <ChosenPatient
                    name={personName(chosen)}
                    number={chosen.patient_number}
                    changeHref="/queue#walk-in"
                  />
                  <AllergyBanner hasAllergies={chosen.has_allergies} notes={chosen.allergy_notes} />
                  <ActionForm action={addWalkIn} aria-label="Add to the queue">
                    <input type="hidden" name="patient_id" value={chosen.id} />
                    <label className="grid min-h-11 cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3">
                      <input
                        type="checkbox"
                        name="emergency"
                        className="row-span-2 size-5 accent-primary"
                      />
                      <span className="font-semibold">This is an emergency</span>
                      <span className="text-sm text-muted">
                        Seen first, and never asked to pay first.
                      </span>
                    </label>
                    <div>
                      <SubmitButton>Add {personName(chosen)} to the queue</SubmitButton>
                    </div>
                  </ActionForm>
                </>
              ) : (
                <PatientPicker
                  db={supabase}
                  basePath="/queue"
                  anchor="walk-in"
                  q={params.q}
                  timezone={tz}
                  compact
                />
              )}
            </Panel>
          </div>
        </div>
      </div>
      <p className="mt-6 flex items-center gap-3 rounded-xl bg-surface-muted px-5 py-4 text-ink-soft">
        <Siren aria-hidden="true" className="size-5 shrink-0 text-primary" />
        An emergency goes straight to a doctor. The system never asks for payment first.
      </p>
    </>
  );
}

function DoctorState({ name, detail }: { name: string; detail: string }) {
  return (
    <div>
      <p className="font-semibold text-ink">{name}</p>
      <p className="text-sm text-muted">{detail}</p>
    </div>
  );
}

function FeeText({ fee }: { fee: Fee }) {
  return (
    <p className="text-sm text-ink-soft">
      Consultation {fee.text} {fee.billed ? "is at the cashier" : "not paid"}
    </p>
  );
}

function Marks({ emergency, allergies }: { emergency: boolean; allergies?: boolean }) {
  if (!emergency && !allergies) return null;
  return (
    <span className="mt-0.5 flex flex-wrap gap-1.5">
      {emergency ? (
        <Badge variant="danger" className="[&_svg]:size-3.5">
          <Siren aria-hidden="true" />
          Emergency
        </Badge>
      ) : null}
      {allergies ? <Badge variant="danger">Allergies</Badge> : null}
    </span>
  );
}
