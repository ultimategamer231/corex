import { Badge } from "@corex/ui/components/badge";
import { EmptyState } from "@corex/ui/components/empty-state";
import { cn } from "@corex/ui/lib/utils";
import { Check, Clock, DoorClosed, PackageSearch, Sparkles, SprayCan, Wrench } from "lucide-react";
import { FormDialog } from "@/components/form-dialog";
import { ProblemFields } from "@/components/problem-form";
import { type FormAction, StateButton } from "@/components/state-button";
import type { Job } from "@/lib/jobs";
import { byNumber, floorName } from "@/lib/rooms";

const HEADING = "text-base font-bold";
type Actions = {
  setState: FormAction;
  report: FormAction;
  /** Only when the hotel has Lost and found. */
  found?: FormAction;
};

/** The housekeeper's list: what is being cleaned, what comes next, and what is not empty yet. */
export function JobList({ list, ...actions }: { list: readonly Job[] } & Actions) {
  const jobs = list.filter((j) => !j.busy);
  const now = jobs.filter((j) => j.state === "cleaning");
  const next = jobs.filter((j) => j.state === "dirty");
  const busy = list.filter((j) => j.busy);
  return (
    <div className="flex flex-col gap-6">
      {jobs.length === 0 ? (
        <EmptyState
          icon={<Sparkles />}
          title="Every room is clean"
          description="A room comes here by itself when its guest has left."
        />
      ) : null}
      {now.length > 0 ? (
        <section aria-labelledby="now" className="flex flex-col gap-2.5">
          <h2 id="now" className={HEADING}>
            Being cleaned
          </h2>
          <ul className="flex flex-col gap-3">
            {now.map((j) => (
              <JobCard key={j.room_id} job={j} started {...actions} />
            ))}
          </ul>
        </section>
      ) : null}
      {next.length > 0 ? (
        <section aria-labelledby="next" className="flex flex-col gap-2.5">
          <h2 id="next" className={HEADING}>
            Next, in this order
          </h2>
          <ul className="flex flex-col gap-3">
            {next.map((j, i) => (
              <JobCard key={j.room_id} job={j} first={i === 0} {...actions} />
            ))}
          </ul>
        </section>
      ) : null}
      {busy.length > 0 ? (
        <section aria-labelledby="busy" className="flex flex-col gap-2.5">
          <h2 id="busy" className={HEADING}>
            Not empty yet
          </h2>
          <ul className="flex flex-col divide-y divide-border-strong/40 rounded-xl border border-border-strong/40 bg-background px-4">
            {busy.map((j) => (
              <li key={j.room_id} className="flex min-h-13 items-center justify-between">
                <span className="flex items-center gap-2 font-semibold">
                  <DoorClosed aria-hidden="true" className="size-5 text-muted" />
                  {j.number}
                </span>
                <span className="text-[15px] text-ink-soft">
                  {j.needed_by ? `by ${j.needed_by.slice(0, 5)}` : "leaves today"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** The button for a problem anywhere in the house. */
export function ReportButton({
  rooms,
  report,
}: {
  rooms: { id: string; number: string }[];
  report: FormAction;
}) {
  return (
    <FormDialog
      trigger={
        <>
          <Wrench aria-hidden="true" />
          Report a problem
        </>
      }
      title="Report a problem"
      description="The front desk sees it at once."
      action={report}
      submit="Report"
    >
      <ProblemFields rooms={[...rooms].sort(byNumber)} />
    </FormDialog>
  );
}

function JobCard({
  job: j,
  started = false,
  first = false,
  setState,
  report,
  found,
}: {
  job: Job;
  started?: boolean;
  first?: boolean;
} & Actions) {
  return (
    <li
      className={cn(
        "flex flex-col gap-3 rounded-xl border bg-background p-4",
        started ? "border-primary" : "border-border-strong/40",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-display text-2xl leading-none font-bold">{j.number}</p>
          <p className="mt-1.5 text-sm text-muted">
            {j.type_name}, {floorName(j.floor).toLowerCase()}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <p className="flex items-center gap-1.5 pt-0.5 text-[15px] font-semibold text-ink-soft">
            <Clock aria-hidden="true" className="size-4 text-primary" />
            {j.needed_by ? `by ${j.needed_by.slice(0, 5)}` : "no hurry"}
          </p>
          {started && !j.mine ? <Badge>Somebody else</Badge> : null}
          {j.open_problems > 0 ? <Badge variant="warning">Problem reported</Badge> : null}
        </div>
      </div>
      {started ? (
        <StateButton
          action={setState}
          room={j.room_id}
          state="clean"
          variant="accent"
          className="min-h-13 w-full"
        >
          <Check aria-hidden="true" />
          It is clean<span className="sr-only"> room {j.number}</span>
        </StateButton>
      ) : (
        <StateButton
          action={setState}
          room={j.room_id}
          state="cleaning"
          variant={first ? "primary" : "secondary"}
          className="min-h-13 w-full"
        >
          <SprayCan aria-hidden="true" />
          Start<span className="sr-only"> room {j.number}</span>
        </StateButton>
      )}
      <div className="-mt-1 -mb-1.5 flex gap-2 *:flex-1">
        <FormDialog
          variant="ghost"
          className="px-2 text-primary"
          trigger={
            <>
              <Wrench aria-hidden="true" />
              Problem<span className="sr-only"> in room {j.number}</span>
            </>
          }
          title={`A problem in room ${j.number}`}
          description="The front desk sees it at once."
          action={report}
          submit="Report"
        >
          <ProblemFields rooms={[]} room={j.room_id} />
        </FormDialog>
        {found ? (
          <FormDialog
            variant="ghost"
            className="px-2 text-primary"
            trigger={
              <>
                <PackageSearch aria-hidden="true" />
                Found<span className="sr-only"> something in room {j.number}</span>
              </>
            }
            title={`Found in room ${j.number}`}
            description="Bring it to the front desk. They look for the guest."
            action={found}
          >
            <ProblemFields about="found" rooms={[]} room={j.room_id} />
          </FormDialog>
        ) : null}
      </div>
    </li>
  );
}
