import { longDay, personName, todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Initials } from "@corex/ui/components/initials";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import { Stat } from "@corex/ui/components/stat";
import { cn } from "@corex/ui/lib/utils";
import {
  ArrowLeftRight,
  BedDouble,
  BedSingle,
  Check,
  CircleCheck,
  Clock,
  Lock,
  LogOut,
  Pill,
  SprayCan,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { AutoRefresh } from "@/components/auto-refresh";
import { BedSelect } from "@/components/bed-select";
import { ageText, loadClinicians, shortName, timeOf } from "@/lib/clinic";
import { requireFeature } from "@/lib/feature-state";
import { getSettings } from "@/lib/org";
import { ADMIN, CLINICAL, FRONT_DESK, WARDS_VIEW } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import {
  type Bed,
  dayOfStay,
  freeBeds,
  leavingBadge,
  loadWards,
  openStays,
  refreshNights,
  type Stay,
  waitText,
  type Ward,
} from "@/lib/wards";
import { loadDue, nextToDo, whenText } from "@/lib/ward-care";
import { giveBed, movePatient, setBedClean } from "./actions";

export const metadata: Metadata = { title: "Wards and beds" };

type Props = { searchParams: Promise<{ give?: string; move?: string }> };

const name = (s: Stay) => (s.patients ? personName(s.patients) : "Patient");
const count = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** Who is in which bed, which beds are free, and who waits for one (CLN-21, CLN-23). */
export default async function WardsPage({ searchParams }: Props) {
  const { supabase, member } = await requireRoles(WARDS_VIEW);
  await requireFeature("wards");
  const { timezone: tz } = await getSettings();
  const today = todayIso(tz);
  await refreshNights(supabase);
  const clinical = memberHas(member, CLINICAL);
  const [params, wards, stays, clinicians, dues] = await Promise.all([
    searchParams,
    loadWards(supabase),
    openStays(supabase),
    loadClinicians(supabase),
    clinical ? loadDue(supabase) : [],
  ]);
  const now = new Date();
  const desk = memberHas(member, FRONT_DESK);
  const doctors = new Map(clinicians.map((c) => [c.id, shortName(c.name)]));
  const waiting = stays.filter((s) => s.status === "waiting");
  const inBed = stays.filter((s) => s.status === "in");
  const leaving = inBed.filter((s) => s.leaving);
  const open = leaving.length
    ? rows(await supabase.rpc("open_bills", { p_patient_ids: leaving.map((s) => s.patient_id) }))
        .length
    : 0;
  const todo = new Map(
    dues.flatMap((d) => {
      const next = nextToDo(d, now);
      return next ? [[d.admission_id, next] as const] : [];
    }),
  );
  const doses = dues.reduce((n, d) => n + d.doses_due, 0);
  const nextDose = dues
    .map((d) => d.next_dose_at as string | null)
    .filter((at) => at !== null)
    .sort((a, b) => Date.parse(a) - Date.parse(b))[0];
  // The longest wait first; what has no time comes last.
  const list = inBed
    .flatMap((s) => {
      const next = todo.get(s.id);
      return next ? [{ stay: s, next }] : [];
    })
    .sort((a, b) => (a.next.at ?? "9").localeCompare(b.next.at ?? "9"));
  const byBed = new Map(inBed.map((s) => [s.bed?.id, s]));
  const beds = wards.flatMap((w) => w.beds);
  const cleaning = beds.filter((b) => b.cleaning_since && !byBed.has(b.id)).length;
  const giving = waiting.find((s) => s.id === params.give) ?? null;
  const free = freeBeds(wards, stays, giving?.ward_id);
  const freeCount = free.reduce((n, w) => n + w.beds.length, 0);

  return (
    <>
      <AutoRefresh />
      <PageHeader
        title="Wards and beds"
        description={`${longDay(today)}, ${timeOf(new Date(), tz)}`}
        actions={
          desk && freeCount ? (
            <>
              {inBed.length ? (
                <Link
                  className={buttonVariants({ variant: "secondary" })}
                  href="/wards?move=1#move"
                >
                  <ArrowLeftRight aria-hidden="true" />
                  Move a patient
                </Link>
              ) : null}
              {waiting[0] ? (
                <Link
                  className={buttonVariants({ variant: "accent" })}
                  href={`/wards?give=${waiting[0].id}#give`}
                >
                  <BedDouble aria-hidden="true" />
                  Give a patient a bed
                </Link>
              ) : null}
            </>
          ) : undefined
        }
      />
      {beds.length === 0 ? (
        <EmptyState
          icon={<BedDouble />}
          title="No beds yet"
          description="The Admin adds the wards and their beds under Settings."
          action={
            memberHas(member, ADMIN) ? (
              <Link className={buttonVariants({ variant: "accent" })} href="/settings?tab=wards">
                Add the first ward
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <Stat
              icon={<BedDouble />}
              label="In the wards"
              value={inBed.length}
              detail={`of ${count(beds.length, "bed")}`}
            />
            <Stat
              icon={<CircleCheck />}
              label="Free beds"
              value={freeCount}
              detail={cleaning ? `${cleaning} more being cleaned` : "Clean and ready"}
            />
            <Stat
              icon={<Clock />}
              label="Waiting for a bed"
              value={waiting.length}
              detail={waiting[0] ? `Longest: ${waitText(waiting[0].asked_at)}` : "Nobody"}
            />
            {clinical ? (
              <Stat
                icon={<Pill />}
                label="Medicines due"
                value={doses}
                detail={
                  nextDose ? `Next at ${whenText(nextDose, today, tz)}` : "No more on the chart"
                }
              />
            ) : (
              <Stat
                icon={<LogOut />}
                label="Going home"
                value={leaving.length}
                detail={
                  leaving.length === 0
                    ? "Nobody yet"
                    : open
                      ? `${count(open, "bill")} still open`
                      : "All bills are paid"
                }
              />
            )}
          </div>

          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
            <div className="order-2 flex min-w-0 flex-col gap-6 xl:order-1">
              {wards
                .filter((w) => w.beds.length)
                .map((w) => (
                  <div key={w.id} id={`ward-${w.id}`} className="scroll-mt-24">
                    <Panel
                      id={`ward-title-${w.id}`}
                      title={w.name}
                      caption={`${w.beds.filter((b) => byBed.has(b.id)).length} of ${count(w.beds.length, "bed")} in use`}
                    >
                      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                        {w.beds.map((b) => (
                          <li key={b.id} className="flex min-w-0">
                            <BedCard
                              bed={b}
                              stay={byBed.get(b.id)}
                              todo={todo.get(byBed.get(b.id)?.id ?? "")?.text}
                              watched={clinical}
                              desk={desk}
                              doctors={doctors}
                              today={today}
                              timezone={tz}
                            />
                          </li>
                        ))}
                      </ul>
                    </Panel>
                  </div>
                ))}
            </div>

            <div className="order-1 flex min-w-0 flex-col gap-6 xl:order-2">
              {clinical ? (
                <Panel
                  id="next"
                  title="Next to do"
                  caption={list.length ? count(list.length, "patient") : undefined}
                >
                  {list.length === 0 ? (
                    <p className="text-muted">Everything is done for now.</p>
                  ) : (
                    <ul className="-my-3 flex flex-col divide-y divide-border">
                      {list.slice(0, 8).map(({ stay: s, next }) => (
                        <li key={s.id} className="py-2">
                          <Link
                            className="-my-2.5 inline-flex min-h-11 items-center py-2.5 font-semibold text-primary underline"
                            href={`/wards/${s.id}`}
                          >
                            {s.bed?.name}, {name(s)}
                          </Link>
                          <p className="text-sm text-ink-soft">
                            {next.text}
                            {next.at ? `, since ${whenText(next.at, today, tz)}` : ""}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                  {list.length > 8 ? (
                    <p className="text-sm text-muted">
                      And {count(list.length - 8, "more patient")} on the beds below.
                    </p>
                  ) : null}
                </Panel>
              ) : null}
              <Panel
                id="waiting"
                title="Waiting for a bed"
                caption={waiting.length ? count(waiting.length, "patient") : undefined}
              >
                {waiting.length === 0 ? (
                  <p className="text-muted">Nobody. A doctor asks for a bed from the visit.</p>
                ) : (
                  <ul className="-my-3 flex flex-col divide-y divide-border">
                    {waiting.map((s) => (
                      <li key={s.id} className="flex flex-col gap-3 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <Initials name={name(s)} />
                            <div className="min-w-0">
                              <Link
                                className="-my-2.5 inline-flex min-h-11 items-center py-2.5 font-semibold text-primary underline"
                                href={`/wards/${s.id}`}
                              >
                                {name(s)}
                              </Link>
                              <p className="text-sm text-muted">
                                {[doctors.get(s.doctor_id), s.wards?.name, waitText(s.asked_at)]
                                  .filter(Boolean)
                                  .join(", ")}
                              </p>
                            </div>
                          </div>
                          {desk && giving?.id !== s.id ? (
                            <Link
                              className={buttonVariants({ size: "sm" })}
                              href={`/wards?give=${s.id}#give`}
                            >
                              Choose a bed
                              <span className="sr-only"> for {name(s)}</span>
                            </Link>
                          ) : null}
                        </div>
                        {desk && giving?.id === s.id ? (
                          <div id="give" className="scroll-mt-24">
                            <GiveForm stay={s} free={free} />
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>

              {desk && params.move && inBed.length ? (
                <div id="move" className="scroll-mt-24">
                  <Panel id="move-title" title="Move a patient">
                    <MoveForm stays={inBed} free={free} chosen={params.move} />
                  </Panel>
                </div>
              ) : null}

              <Panel id="all-wards" title="All wards">
                <ul className="-my-1 flex flex-col divide-y divide-border">
                  {wards.map((w) => (
                    <WardLine key={w.id} ward={w} byBed={byBed} />
                  ))}
                </ul>
              </Panel>

              <p className="flex gap-3 rounded-xl bg-surface-muted p-4 text-[15px] text-ink-soft">
                <Lock aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
                Reception sees names and beds only. Why somebody is here stays with doctors and
                nurses.
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function WardLine({ ward, byBed }: { ward: Ward; byBed: Map<string | undefined, Stay> }) {
  const used = ward.beds.filter((b) => byBed.has(b.id)).length;
  const cleaning = ward.beds.filter((b) => b.cleaning_since && !byBed.has(b.id)).length;
  return (
    <li className="flex items-center justify-between gap-3 py-2">
      <div className="min-w-0">
        <Link
          className="-my-2.5 inline-flex min-h-11 items-center py-2.5 font-semibold text-primary underline"
          href={`#ward-${ward.id}`}
        >
          {ward.name}
        </Link>
        <p className="text-sm text-muted">
          {used} of {count(ward.beds.length, "bed")} in use
          {cleaning ? `, ${cleaning} being cleaned` : ""}
        </p>
      </div>
      <p className="font-bold whitespace-nowrap">{ward.beds.length - used - cleaning} free</p>
    </li>
  );
}

function BedCard({
  bed,
  stay,
  todo,
  watched,
  desk,
  doctors,
  today,
  timezone,
}: {
  bed: Bed;
  stay: Stay | undefined;
  /** What waits for this patient; only for doctors and nurses. */
  todo: string | undefined;
  watched: boolean;
  desk: boolean;
  doctors: Map<string, string>;
  today: string;
  timezone: string;
}) {
  const card =
    "relative flex min-h-36 min-w-0 flex-1 flex-col rounded-xl border p-3.5 text-[15px] sm:p-4";
  const Icon = stay ? BedDouble : BedSingle;
  const top = (
    <div className="flex items-center justify-between gap-2">
      <h3 className="font-display text-lg font-extrabold">{bed.name}</h3>
      <Icon
        aria-hidden="true"
        className={cn("size-5", stay || bed.cleaning_since ? "text-muted" : "text-primary")}
      />
    </div>
  );
  if (stay) {
    const age = stay.patients?.date_of_birth ? ageText(stay.patients.date_of_birth, today) : null;
    // A child is known by the age, everybody else by the doctor.
    const years = age?.endsWith(" years") ? Number.parseInt(age, 10) : null;
    const child = age && (years === null ? `${age} old` : years < 13 && `age ${years}`);
    const badge = leavingBadge(stay.leaving);
    return (
      <div className={cn(card, "border-border bg-background hover:border-primary")}>
        {top}
        <Link
          href={`/wards/${stay.id}`}
          className="flex min-h-11 items-center py-1 font-semibold break-words text-ink after:absolute after:inset-0 after:rounded-xl"
        >
          {name(stay)}
        </Link>
        <p className="text-sm text-muted">
          Day {stay.admitted_at ? dayOfStay(stay.admitted_at, today, timezone) : 1},{" "}
          {child || (doctors.get(stay.doctor_id) ?? "former doctor")}
        </p>
        {badge || watched ? (
          <p className="mt-auto flex flex-wrap gap-1.5 pt-2">
            {badge ? (
              <Badge variant="info" className="[&_svg]:size-3.5">
                <LogOut aria-hidden="true" />
                {badge}
              </Badge>
            ) : null}
            {todo ? (
              <Badge variant="warning" className="whitespace-normal [&_svg]:size-3.5">
                <Clock aria-hidden="true" />
                {todo}
              </Badge>
            ) : watched && !badge ? (
              <Badge variant="brand" className="[&_svg]:size-3.5">
                <Check aria-hidden="true" />
                Steady
              </Badge>
            ) : null}
          </p>
        ) : null}
      </div>
    );
  }
  if (bed.cleaning_since)
    return (
      <div className={cn(card, "gap-1 border-dashed border-border-strong bg-background")}>
        {top}
        <p>
          <Badge variant="neutral" className="[&_svg]:size-3.5">
            <SprayCan aria-hidden="true" />
            Being cleaned
          </Badge>
        </p>
        <p className="text-sm text-muted">Since {timeOf(bed.cleaning_since, timezone)}</p>
        {desk ? (
          <ActionForm action={setBedClean} className="mt-auto pt-1" aria-label={`Bed ${bed.name}`}>
            <input type="hidden" name="id" value={bed.id} />
            <input type="hidden" name="clean" value="yes" />
            <SubmitButton size="sm" variant="secondary" pendingLabel="Saving...">
              It is clean
              <span className="sr-only">: bed {bed.name}</span>
            </SubmitButton>
          </ActionForm>
        ) : null}
      </div>
    );
  return (
    <div className={cn(card, "border-dashed border-border-strong bg-surface")}>
      {top}
      <p className="my-auto text-muted">Ready for a patient</p>
      <p>
        <Badge variant="brand" className="[&_svg]:size-3.5">
          <Check aria-hidden="true" />
          Free
        </Badge>
      </p>
    </div>
  );
}

function GiveForm({ stay, free }: { stay: Stay; free: Ward[] }) {
  if (free.length === 0)
    return <p className="text-warning">No bed is free and clean now. Mark a clean bed first.</p>;
  return (
    <ActionForm action={giveBed} aria-label={`Choose a bed for ${name(stay)}`}>
      <input type="hidden" name="id" value={stay.id} />
      <FormField name="bed_id" label="Bed" required>
        <BedSelect wards={free} />
      </FormField>
      <div className="flex flex-wrap gap-2">
        <SubmitButton variant="accent" pendingLabel="Saving...">
          Give this bed
        </SubmitButton>
        <Link className={buttonVariants({ variant: "ghost" })} href="/wards">
          Not now
        </Link>
      </div>
    </ActionForm>
  );
}

function MoveForm({ stays, free, chosen }: { stays: Stay[]; free: Ward[]; chosen: string }) {
  return (
    <ActionForm action={movePatient} aria-label="Move a patient">
      <FormField name="id" label="Patient" required>
        <Select defaultValue={stays.some((s) => s.id === chosen) ? chosen : ""}>
          <option value="">Choose a patient</option>
          {stays.map((s) => (
            <option key={s.id} value={s.id}>
              {s.bed?.name}, {name(s)}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField name="bed_id" label="New bed" required>
        <BedSelect wards={free} />
      </FormField>
      <FormField name="reason" label="Why" hint="Reception reads this too, so nothing medical.">
        <Input autoComplete="off" maxLength={200} />
      </FormField>
      <div>
        <SubmitButton pendingLabel="Moving...">Move the patient</SubmitButton>
      </div>
    </ActionForm>
  );
}
