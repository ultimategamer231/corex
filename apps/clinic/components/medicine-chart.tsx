import { ConfirmAction } from "@corex/product/components/confirm-action";
import { Badge } from "@corex/ui/components/badge";
import { Panel } from "@corex/ui/components/dashboard";
import { Input } from "@corex/ui/components/input";
import { cn } from "@corex/ui/lib/utils";
import { Check, Clock, X } from "lucide-react";
import { correctDose, setMedicineTimes, tickDose } from "@/app/(app)/wards/care-actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { type Medicine, medicineUse } from "@/lib/prescriptions";
import {
  type ChartLine,
  doseState,
  linesToShow,
  timesText,
  usualTimes,
  whenText,
} from "@/lib/ward-care";

type Props = {
  admissionId: string;
  medicines: Medicine[];
  lines: ChartLine[];
  /** The hours of each medicine; a medicine that is missing here has none yet. */
  times: Map<string, string[]>;
  today: string;
  timezone: string;
  /** False once the patient has left: the chart is only read then. */
  open: boolean;
};

/** Every dose of today with its tick (CLN-22), and the hours each medicine is given. */
export function MedicineChart(props: Props) {
  const { admissionId, medicines, lines, times, today, timezone, open } = props;
  const byId = new Map(medicines.map((m) => [m.id, m]));
  const now = new Date();
  const shown = open ? linesToShow(lines, today, timezone, now) : [];
  const due = shown.filter((l) => doseState(l, now) === "due").length;
  const using = medicines.filter((m) => !m.stopped_at);
  const old = lines.filter((l) => l.dose_id !== null || doseState(l, now) === "due");
  return (
    <Panel
      id="medicines"
      title={open ? "Medicines today" : "Medicines"}
      caption={due ? `${due} due` : undefined}
    >
      {medicines.length === 0 ? (
        <p className="text-muted">
          No medicine for the ward yet. The doctor prescribes it in the visit.
        </p>
      ) : null}
      {open && medicines.length && shown.length === 0 ? (
        <p className="text-muted">Nothing on the chart for today.</p>
      ) : null}
      {shown.length ? (
        <ul className="-mx-2 flex flex-col divide-y divide-border" aria-label="Doses of today">
          {shown.map((l) => (
            <Dose
              key={l.dose_id ?? `${l.item_id}${l.due_at}`}
              line={l}
              medicine={byId.get(l.item_id)}
              admissionId={admissionId}
              today={today}
              timezone={timezone}
              now={now}
            />
          ))}
        </ul>
      ) : null}
      {shown.length ? (
        <p className="text-sm text-muted">
          &quot;Not given&quot; asks for the reason, and the doctor sees it.
        </p>
      ) : null}

      {open && using.length ? (
        <div className="border-t border-border pt-4">
          <h3 className="font-bold">When each medicine is given</h3>
          <ul className="flex flex-col divide-y divide-border">
            {using.map((m) => (
              <Times key={m.id} medicine={m} times={times.get(m.id)} admissionId={admissionId} />
            ))}
          </ul>
        </div>
      ) : null}

      {old.length ? (
        <details open={!open}>
          <summary className="min-h-11 cursor-pointer content-center font-semibold text-primary">
            Every dose of this stay ({old.length})
          </summary>
          <ul className="flex flex-col divide-y divide-border">
            {[...old].reverse().map((l) => (
              <li key={l.dose_id ?? `${l.item_id}${l.due_at}`} className="py-2.5">
                <p className="font-semibold">
                  {byId.get(l.item_id)?.medicine},{" "}
                  {whenText(l.due_at ?? l.ticked_at ?? "", today, timezone)}
                </p>
                <p className="text-sm text-ink-soft">{tickText(l, today, timezone)}</p>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </Panel>
  );
}

/** "Given, Esther Kolubah, 08:05. Corrected: ticked the wrong line". */
function tickText(l: ChartLine, today: string, timezone: string): string {
  if (l.given === null) return "Not ticked";
  const who = [
    l.ticked_by_name ?? "Former colleague",
    whenText(l.ticked_at ?? "", today, timezone),
  ];
  const text = [l.given ? "Given" : "Not given", ...who].join(", ");
  if (l.correction_reason) return `${text}. Corrected: ${l.correction_reason}`;
  return l.reason ? `${text}. ${l.reason}` : text;
}

function Dose({
  line,
  medicine,
  admissionId,
  today,
  timezone,
  now,
}: {
  line: ChartLine;
  medicine: Medicine | undefined;
  admissionId: string;
  today: string;
  timezone: string;
  now: Date;
}) {
  const state = doseState(line, now);
  const time = whenText(line.due_at ?? line.ticked_at ?? "", today, timezone);
  const name = medicine?.medicine ?? "Medicine";
  const about = <span className="sr-only">: {`${name}, ${time}`}</span>;
  const open = state === "due" || state === "soon";
  const fields = {
    id: crypto.randomUUID(),
    admission_id: admissionId,
    item_id: line.item_id,
    due_at: line.due_at ?? "",
  };
  return (
    <li
      className={cn(
        "grid gap-x-4 gap-y-2 rounded-lg px-2 py-3 sm:grid-cols-[minmax(0,1fr)_7.5rem_minmax(0,1.3fr)] sm:items-center",
        state === "due" && "bg-tint",
      )}
    >
      <div className="min-w-0">
        <p className="font-semibold break-words">{name}</p>
        <p className="text-sm text-ink-soft">{medicine?.dose}</p>
      </div>
      <p className={cn("font-semibold", state === "due" ? "text-ink" : "text-ink-soft")}>
        {time}
        {line.due_at ? null : <span className="block text-sm font-normal">outside the times</span>}
      </p>
      {open ? (
        <div className="flex flex-wrap items-start gap-2">
          <ActionForm action={tickDose} aria-label={`${name}, ${time}`}>
            {Object.entries({ ...fields, given: "yes" }).map(([key, value]) => (
              <input key={key} type="hidden" name={key} value={value} />
            ))}
            <SubmitButton size="sm">
              <Check aria-hidden="true" />
              Given
              {about}
            </SubmitButton>
          </ActionForm>
          <ConfirmAction
            action={tickDose}
            fields={{ ...fields, given: "no" }}
            triggerLabel={<>Not given{about}</>}
            title={`${name} was not given`}
            description={`The dose of ${time}. The doctor sees the reason.`}
            confirmLabel="Save"
            reasonLabel="Why"
            variant="primary"
          />
        </div>
      ) : state === "later" ? (
        <p>
          <Badge variant="neutral" className="[&_svg]:size-3.5">
            <Clock aria-hidden="true" />
            Later
          </Badge>
        </p>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <Badge variant={state === "given" ? "brand" : "warning"} className="[&_svg]:size-3.5">
              {state === "given" ? <Check aria-hidden="true" /> : <X aria-hidden="true" />}
              {state === "given" ? "Given" : "Not given"}
            </Badge>
            <p className="mt-1 text-sm text-ink-soft">
              {[
                line.ticked_by_name ?? "Former colleague",
                whenText(line.ticked_at ?? "", today, timezone),
              ].join(", ")}
            </p>
            {line.reason || line.correction_reason ? (
              <p className="text-sm break-words text-ink-soft">
                {line.correction_reason ? `Corrected: ${line.correction_reason}` : line.reason}
              </p>
            ) : null}
          </div>
          <ConfirmAction
            action={correctDose}
            fields={{
              id: crypto.randomUUID(),
              dose_id: line.dose_id ?? "",
              given: state === "given" ? "no" : "yes",
            }}
            triggerLabel={<>Correct{about}</>}
            triggerVariant="ghost"
            title={state === "given" ? "It was not given after all?" : "It was given after all?"}
            description={`${name}, ${time}. The first tick stays in the history with your reason.`}
            confirmLabel={state === "given" ? "It was not given" : "It was given"}
            reasonLabel="What was wrong"
            variant="primary"
          />
        </div>
      )}
    </li>
  );
}

function Times({
  medicine: m,
  times,
  admissionId,
}: {
  medicine: Medicine;
  times: string[] | undefined;
  admissionId: string;
}) {
  const about = <span className="sr-only">: {m.medicine}</span>;
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 basis-48">
          <p className="font-semibold break-words">{m.medicine}</p>
          <p className="text-sm text-ink-soft">{medicineUse(m)}</p>
          {m.note ? <p className="text-sm text-muted">{m.note}</p> : null}
          {times ? (
            <p className="mt-1 text-[15px] font-semibold text-primary">
              {times.length ? timesText(times) : "Only when needed"}
            </p>
          ) : (
            <p className="mt-1 text-[15px] font-semibold text-warning">No times yet</p>
          )}
        </div>
        <ConfirmAction
          action={tickDose}
          fields={{
            id: crypto.randomUUID(),
            admission_id: admissionId,
            item_id: m.id,
            due_at: "",
            given: "yes",
          }}
          triggerLabel={<>Given now{about}</>}
          title={`${m.medicine} given just now?`}
          description="For the first dose, or when the patient needed it between the times."
          confirmLabel="Yes, given now"
          reasonLabel="Why now"
          reasonRequired={false}
          variant="primary"
        />
      </div>
      <details open={!times}>
        <summary className="min-h-11 cursor-pointer content-center font-semibold text-primary">
          {times ? "Change the times" : "Choose the times"}
          {about}
        </summary>
        <ActionForm
          action={setMedicineTimes}
          aria-label={`Times for ${m.medicine}`}
          resetOnSuccess={false}
        >
          <input type="hidden" name="admission_id" value={admissionId} />
          <input type="hidden" name="item_id" value={m.id} />
          <FormField
            name="times"
            label="Times of the day"
            hint="For example 08:00, 14:00, 20:00. Empty: only when needed."
          >
            <Input
              autoComplete="off"
              defaultValue={times ? timesText(times) : usualTimes(m.how_often)}
            />
          </FormField>
          <div>
            <SubmitButton size="sm" variant="secondary">
              Save the times{about}
            </SubmitButton>
          </div>
        </ActionForm>
      </details>
    </li>
  );
}
