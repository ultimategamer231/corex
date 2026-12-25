import { rows } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { cn } from "@corex/ui/lib/utils";
import { Check, Clock, DoorClosed, Sparkles, SprayCan, Wrench } from "lucide-react";
import type { Metadata } from "next";
import { AutoRefresh } from "@/components/auto-refresh";
import { FormDialog } from "@/components/form-dialog";
import { ProblemFields } from "@/components/problem-form";
import { StateButton } from "@/components/state-button";
import { DESK, HOUSE } from "@/lib/roles";
import { byNumber, floorName } from "@/lib/rooms";
import { requireRoles } from "@/lib/session";
import type { HotelDb } from "@/lib/supabase";
import { reportProblem } from "../house-actions";

export const metadata: Metadata = { title: "Rooms to clean" };

const readList = async (supabase: HotelDb) => rows(await supabase.rpc("cleaning_list"));
type Job = Omit<Awaited<ReturnType<typeof readList>>[number], "needed_by"> & {
  needed_by: string | null;
};

const HEADING = "text-base font-bold";

/** The housekeeper's phone: rooms and times, no names (HOT-10). */
export default async function CleanPage() {
  const { supabase } = await requireRoles([...HOUSE, ...DESK]);
  const [list, done, rooms] = await Promise.all([
    readList(supabase) as Promise<Job[]>,
    supabase.rpc("cleaned_today").then(rows),
    supabase.rpc("house_rooms").then(rows),
  ]);
  const jobs = list.filter((j) => !j.busy);
  const now = jobs.filter((j) => j.state === "cleaning");
  const next = jobs.filter((j) => j.state === "dirty");
  const busy = list.filter((j) => j.busy);
  return (
    <div className="mx-auto max-w-2xl">
      <AutoRefresh />
      <PageHeader
        title="Rooms to clean"
        description={`${jobs.length} to clean, ${done} done today`}
        actions={
          <FormDialog
            trigger={
              <>
                <Wrench aria-hidden="true" />
                Report a problem
              </>
            }
            title="Report a problem"
            description="The front desk sees it at once."
            action={reportProblem}
            submit="Report"
          >
            <ProblemFields rooms={[...rooms].sort(byNumber)} />
          </FormDialog>
        }
      />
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
                <JobCard key={j.room_id} job={j} started />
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
                <JobCard key={j.room_id} job={j} first={i === 0} />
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
    </div>
  );
}

function JobCard({
  job: j,
  started = false,
  first = false,
}: {
  job: Job;
  started?: boolean;
  first?: boolean;
}) {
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
        <StateButton room={j.room_id} state="clean" variant="accent" className="min-h-13 w-full">
          <Check aria-hidden="true" />
          It is clean<span className="sr-only"> room {j.number}</span>
        </StateButton>
      ) : (
        <StateButton
          room={j.room_id}
          state="cleaning"
          variant={first ? "primary" : "secondary"}
          className="min-h-13 w-full"
        >
          <SprayCan aria-hidden="true" />
          Start<span className="sr-only"> room {j.number}</span>
        </StateButton>
      )}
      <FormDialog
        variant="ghost"
        className="-mt-1 -mb-1.5 w-full text-primary"
        trigger={
          <>
            <Wrench aria-hidden="true" />
            Report a problem<span className="sr-only"> in room {j.number}</span>
          </>
        }
        title={`A problem in room ${j.number}`}
        description="The front desk sees it at once."
        action={reportProblem}
        submit="Report"
      >
        <ProblemFields rooms={[]} room={j.room_id} />
      </FormDialog>
    </li>
  );
}
