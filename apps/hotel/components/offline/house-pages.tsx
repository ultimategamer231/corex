"use client";

import { PageHeader } from "@corex/ui/components/page-header";
import type { Copy } from "@/lib/offline/types";
import { FormDialog } from "@/components/form-dialog";
import { ProblemFields } from "@/components/problem-form";
import { byNumber } from "@/lib/rooms";
import { JobList, ReportButton } from "@/components/job-list";
import { jobsNow } from "@/lib/offline/state";
import { useOfflineDevice } from "./context";
import { WaitingToSend } from "./side";
import { useCleaning } from "./parts";

const roomsOf = (copy: Copy) => ("rooms" in copy ? copy.rooms : []);

export function OfflineClean() {
  const { file, work, desk } = useOfflineDevice();
  const actions = useCleaning();
  const jobs = jobsNow("cleaning" in file.copy ? file.copy.cleaning : [], work, desk ?? undefined);
  const todo = jobs.filter((j) => !j.busy).length;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Rooms to clean"
        description={`${todo} to clean`}
        actions={<ReportButton rooms={roomsOf(file.copy)} report={actions.report} />}
      />
      <div className="flex flex-col gap-6">
        <WaitingToSend />
        <JobList list={jobs} {...actions} />
      </div>
    </div>
  );
}

export function OfflineRepairs() {
  const { file } = useOfflineDevice();
  const { report } = useCleaning();
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Repairs"
        description="The list needs the internet. A new problem does not"
        actions={<ReportButton rooms={roomsOf(file.copy)} report={report} />}
      />
      <WaitingToSend />
    </div>
  );
}

export function OfflineFound() {
  const { file } = useOfflineDevice();
  const { found } = useCleaning();
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Lost and found"
        description="The list needs the internet. Writing something down does not"
        actions={
          found ? (
            <FormDialog
              variant="accent"
              trigger="I found something"
              title="I found something"
              description="Bring it to the front desk. They look for the guest."
              action={found}
            >
              <ProblemFields about="found" rooms={[...roomsOf(file.copy)].sort(byNumber)} />
            </FormDialog>
          ) : undefined
        }
      />
      <WaitingToSend />
    </div>
  );
}
