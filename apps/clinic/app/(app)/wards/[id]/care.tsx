import { formatDateTime } from "@corex/core/dates";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { Panel } from "@corex/ui/components/dashboard";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { Check, CircleAlert, Clock } from "lucide-react";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { ResultHistory } from "@/components/lab-result";
import { MedicineChart } from "@/components/medicine-chart";
import { PendingRecords } from "@/components/pending";
import { TemperatureChart } from "@/components/temperature-chart";
import { VitalsForm } from "@/components/vitals-form";
import { VitalsTable } from "@/components/vitals-table";
import { labList, loadResults, resultWord } from "@/lib/lab";
import { MEDICINE_COLUMNS } from "@/lib/prescriptions";
import type { ClinicDb } from "@/lib/supabase";
import { everyText, loadChart, loadDue, VITALS_EVERY, whenText } from "@/lib/ward-care";
import type { Stay } from "@/lib/wards";
import {
  askWard,
  readHandover,
  setOrderDone,
  setVitalsEvery,
  writeWardNote,
} from "../care-actions";

/** The care of one patient in a bed, for doctors and nurses. */
export async function StayCare({
  db,
  stay,
  doctor,
  me,
  today,
  timezone: tz,
  recording,
}: {
  db: ClinicDb;
  stay: Stay;
  doctor: boolean;
  me: string;
  today: string;
  timezone: string;
  /** The form for the vital signs is open. */
  recording: boolean;
}) {
  const open = stay.status === "in";
  const vitalsQuery = db
    .from("vitals")
    .select(
      "id, recorded_at, temperature_c, pulse_bpm, bp_systolic, bp_diastolic, resp_rate, spo2, weight_kg, height_cm",
    )
    .eq("patient_id", stay.patient_id)
    .gte("recorded_at", stay.admitted_at ?? stay.asked_at);
  const [lines, medicines, vitals, details, orders, notes, names, tests, dues] = await Promise.all([
    loadChart(db, stay.id),
    db
      .from("prescription_items")
      .select(MEDICINE_COLUMNS)
      .eq("encounter_id", stay.encounter_id)
      .eq("for_home", false)
      .order("created_at")
      .order("id")
      .then(rows),
    (stay.left_at ? vitalsQuery.lte("recorded_at", stay.left_at) : vitalsQuery)
      .order("recorded_at", { ascending: false })
      .limit(60)
      .then(rows),
    db.from("admission_details").select("vitals_every").eq("id", stay.id).maybeSingle().then(rows),
    db
      .from("ward_orders")
      .select("id, body, asked_by, asked_at, done_at, done_by")
      .eq("admission_id", stay.id)
      .order("asked_at", { ascending: false })
      .limit(50)
      .then(rows),
    db
      .from("ward_notes")
      .select("id, body, handover, written_by, written_at, read_at, read_by")
      .eq("admission_id", stay.id)
      .order("written_at", { ascending: false })
      .limit(50)
      .then(rows),
    db.rpc("ward_names").then((r) => new Map(rows(r).map((n) => [n.user_id, n.name]))),
    labList(db, { p_encounter_id: stay.encounter_id, p_limit: 20 }),
    open ? loadDue(db) : [],
  ]);
  const times = medicines.length
    ? await db
        .from("medicine_times")
        .select("item_id, times")
        .is("until_at", null)
        .in(
          "item_id",
          medicines.map((m) => m.id),
        )
        .then(rows)
    : [];
  const results = await loadResults(
    db,
    tests.filter((t) => t.state === "sent").map((t) => t.id),
  );
  const due = dues.find((d) => d.admission_id === stay.id);
  const every = details?.vitals_every ?? null;
  const vitalsAt = due?.vitals_due_at ?? null;
  const vitalsLate = vitalsAt !== null && Date.parse(vitalsAt) <= new Date().getTime();
  const last = vitals[0];
  const temperatures = vitals
    .flatMap((v) =>
      v.temperature_c === null ? [] : [{ at: v.recorded_at, value: v.temperature_c }],
    )
    .reverse();
  const by = (id: string | null) => names.get(id ?? "") ?? "Former colleague";
  const unread = notes.filter((n) => n.handover && !n.read_at);
  const tiles = last
    ? [
        ["Pulse", last.pulse_bpm],
        ["Blood pressure", last.bp_systolic && `${last.bp_systolic}/${last.bp_diastolic ?? "-"}`],
        ["Breathing", last.resp_rate],
        ["Oxygen", last.spo2 && `${last.spo2}%`],
      ]
    : [];

  return (
    <div className="flex flex-col gap-6">
      {open
        ? unread.map((n) => (
            <Alert key={n.id} tone="info" role="note" className="flex flex-col gap-3">
              <div>
                <p className="font-bold">From the last shift</p>
                <p className="whitespace-pre-line text-ink">{n.body}</p>
                <p className="text-sm">
                  {by(n.written_by)}, {whenText(n.written_at, today, tz)}
                </p>
              </div>
              {n.written_by === me ? (
                <p className="text-sm">Waits for somebody of the next shift.</p>
              ) : (
                <ActionForm action={readHandover} aria-label="Hand-over">
                  <input type="hidden" name="id" value={n.id} />
                  <div>
                    <SubmitButton size="sm" variant="secondary">
                      <Check aria-hidden="true" />I have read this
                    </SubmitButton>
                  </div>
                </ActionForm>
              )}
            </Alert>
          ))
        : null}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <MedicineChart
            admissionId={stay.id}
            medicines={medicines}
            lines={lines}
            times={new Map(times.map((t) => [t.item_id, t.times as string[]]))}
            today={today}
            timezone={tz}
            open={open}
          />
          <div id="vitals" className="scroll-mt-24">
            <Panel
              id="vitals-title"
              title="Vital signs"
              caption={
                open
                  ? [
                      everyText(every),
                      vitalsAt
                        ? vitalsLate
                          ? `was due ${whenText(vitalsAt, today, tz)}`
                          : `next at ${whenText(vitalsAt, today, tz)}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(", ")
                  : undefined
              }
            >
              {open ? (
                <p>
                  {vitalsLate ? (
                    <Badge variant="warning" className="[&_svg]:size-3.5">
                      <Clock aria-hidden="true" />
                      Check now
                    </Badge>
                  ) : (
                    <Badge variant="brand" className="[&_svg]:size-3.5">
                      <Check aria-hidden="true" />
                      On time
                    </Badge>
                  )}
                </p>
              ) : null}
              <TemperatureChart points={temperatures} timezone={tz} />
              {last ? (
                <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  {tiles.map(([label, value]) => (
                    <div key={label} className="rounded-lg border border-border bg-surface p-3">
                      <dt className="text-sm text-muted">{label}</dt>
                      <dd className="font-display text-lg font-bold">{value || "-"}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
              <PendingRecords
                table="vitals"
                label="Vitals waiting to sync"
                patientId={stay.patient_id}
              />
              {vitals.length ? (
                <details>
                  <summary className="min-h-11 cursor-pointer content-center font-semibold text-primary">
                    All values as a table
                  </summary>
                  <VitalsTable vitals={vitals} timezone={tz} />
                </details>
              ) : null}
              {open ? (
                <details open={recording}>
                  <summary className="min-h-11 cursor-pointer content-center font-semibold text-primary">
                    Record vital signs
                  </summary>
                  <VitalsForm patientId={stay.patient_id} encounterId={stay.encounter_id} />
                </details>
              ) : null}
            </Panel>
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <Panel id="orders" title="What the doctor asked for">
            {orders.length === 0 ? (
              <p className="text-muted">Nothing besides the medicines.</p>
            ) : (
              <ul className="-my-3 flex flex-col divide-y divide-border">
                {orders.map((o) => (
                  <li key={o.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                    <div className="min-w-0 flex-1 basis-44">
                      <p className="font-semibold break-words whitespace-pre-line">{o.body}</p>
                      <p className="text-sm text-muted">
                        {by(o.asked_by)}, {whenText(o.asked_at, today, tz)}
                      </p>
                      {o.done_at ? (
                        <p className="text-sm text-ink-soft">
                          Done by {by(o.done_by)}, {whenText(o.done_at, today, tz)}
                        </p>
                      ) : null}
                    </div>
                    {open ? (
                      <ActionForm action={setOrderDone} aria-label={o.body}>
                        <input type="hidden" name="id" value={o.id} />
                        <input type="hidden" name="done" value={o.done_at ? "no" : "yes"} />
                        <SubmitButton size="sm" variant={o.done_at ? "ghost" : "secondary"}>
                          {o.done_at ? "Undo" : "Done"}
                          <span className="sr-only">: {o.body}</span>
                        </SubmitButton>
                      </ActionForm>
                    ) : o.done_at ? null : (
                      <Badge variant="neutral">Not done</Badge>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {open && doctor ? (
              <>
                <ActionForm
                  action={askWard}
                  aria-label="Ask the ward"
                  className="border-t border-border pt-4"
                >
                  <input type="hidden" name="admission_id" value={stay.id} />
                  <FormField
                    name="body"
                    label="Ask the ward for something"
                    hint="For example: Drip until 16:00, then let the patient drink."
                    required
                  >
                    <Input autoComplete="off" maxLength={300} />
                  </FormField>
                  <div>
                    <SubmitButton size="sm" variant="secondary">
                      Ask the ward
                    </SubmitButton>
                  </div>
                </ActionForm>
                <ActionForm
                  action={setVitalsEvery}
                  aria-label="How often vital signs"
                  resetOnSuccess={false}
                  className="border-t border-border pt-4"
                >
                  <input type="hidden" name="admission_id" value={stay.id} />
                  <FormField name="hours" label="Vital signs">
                    <Select key={every} defaultValue={every ?? "none"}>
                      {VITALS_EVERY.map((h) => (
                        <option key={h} value={h}>
                          {everyText(h)}
                        </option>
                      ))}
                      <option value="none">{everyText(null)}</option>
                    </Select>
                  </FormField>
                  <div>
                    <SubmitButton size="sm" variant="secondary">
                      Save how often
                    </SubmitButton>
                  </div>
                </ActionForm>
              </>
            ) : null}
          </Panel>

          {tests.some((t) => t.state !== "stopped") ? (
            <Panel id="lab" title="Lab tests">
              <ul className="-my-3 flex flex-col divide-y divide-border">
                {tests
                  .filter((t) => t.state !== "stopped")
                  .map((t) => {
                    const found = results.get(t.id) ?? [];
                    const [newest] = found;
                    return (
                      <li key={t.id} className="flex flex-col gap-1 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-semibold">{t.test_name}</p>
                          <Badge
                            variant={newest ? (newest.abnormal ? "danger" : "brand") : "neutral"}
                            className="[&_svg]:size-3.5"
                          >
                            {newest ? (
                              newest.abnormal ? (
                                <CircleAlert aria-hidden="true" />
                              ) : (
                                <Check aria-hidden="true" />
                              )
                            ) : (
                              <Clock aria-hidden="true" />
                            )}
                            {newest ? resultWord(newest) : "No result yet"}
                          </Badge>
                        </div>
                        {newest ? (
                          <details>
                            <summary className="min-h-11 cursor-pointer content-center font-semibold text-primary">
                              See the result<span className="sr-only">: {t.test_name}</span>
                            </summary>
                            <ResultHistory results={found} timezone={tz} />
                          </details>
                        ) : null}
                      </li>
                    );
                  })}
              </ul>
            </Panel>
          ) : null}

          <Panel id="notes" title="Ward notes" caption="Reception does not see these.">
            {notes.length === 0 ? <p className="text-muted">No note yet.</p> : null}
            {notes.length ? (
              <ul className="-my-3 flex flex-col divide-y divide-border">
                {notes.map((n) => (
                  <li key={n.id} className="py-3">
                    <p className="break-words whitespace-pre-line">{n.body}</p>
                    <p className="text-sm text-muted">
                      {n.handover ? "Hand-over, " : ""}
                      {by(n.written_by)}, {formatDateTime(n.written_at, tz)}
                      {n.read_at ? `. Read by ${by(n.read_by)}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            ) : null}
            {open ? (
              <ActionForm
                action={writeWardNote}
                aria-label="Write a ward note"
                className="border-t border-border pt-4"
              >
                <input type="hidden" name="admission_id" value={stay.id} />
                <FormField
                  name="body"
                  label="How is the patient?"
                  hint="A hand-over stands on top until somebody of the next shift has read it."
                  required
                >
                  <Textarea rows={3} maxLength={1000} />
                </FormField>
                <div className="flex flex-wrap gap-2">
                  <SubmitButton size="sm" variant="secondary" name="handover" value="no">
                    Save the note
                  </SubmitButton>
                  <SubmitButton size="sm" name="handover" value="yes">
                    Hand over to the next shift
                  </SubmitButton>
                </div>
              </ActionForm>
            ) : null}
          </Panel>
        </div>
      </div>
    </div>
  );
}
