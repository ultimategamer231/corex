"use client";

import { PageHeader } from "@corex/ui/components/page-header";
import { JobList, ReportButton } from "@/components/job-list";
import { jobsNow } from "@/lib/offline/state";
import { useOfflineDevice } from "./context";
import { WaitingToSend } from "./side";
import { useCleaning } from "./parts";

export function OfflineClean() {
  const { file, work, desk } = useOfflineDevice();
  const actions = useCleaning();
  const jobs = jobsNow(file.copy.cleaning, work, desk ?? undefined);
  const todo = jobs.filter((j) => !j.busy).length;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Rooms to clean"
        description={`${todo} to clean`}
        actions={<ReportButton rooms={file.copy.rooms} report={actions.report} />}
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
        actions={<ReportButton rooms={file.copy.rooms} report={report} />}
      />
      <WaitingToSend />
    </div>
  );
}
