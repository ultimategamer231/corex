import { rows } from "@corex/product/queries";
import { PageHeader } from "@corex/ui/components/page-header";
import type { Metadata } from "next";
import { AutoRefresh } from "@/components/auto-refresh";
import { JobList, ReportButton } from "@/components/job-list";
import { getFeatures } from "@/lib/feature-state";
import { CLEANERS } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { foundThing, reportProblem, setRoomState } from "../house-actions";

export const metadata: Metadata = { title: "Rooms to clean" };

/** The housekeeper's phone: rooms and times, no names (HOT-10). */
export default async function CleanPage() {
  const { supabase } = await requireRoles(CLEANERS);
  const [{ on }, list, done, rooms] = await Promise.all([
    getFeatures(),
    supabase.rpc("cleaning_list").then(rows),
    supabase.rpc("cleaned_today").then(rows),
    supabase.rpc("house_rooms").then(rows),
  ]);
  return (
    <div className="mx-auto max-w-2xl">
      <AutoRefresh />
      <PageHeader
        title="Rooms to clean"
        description={`${list.filter((j) => !j.busy).length} to clean, ${done} done today`}
        actions={<ReportButton rooms={rooms} report={reportProblem} />}
      />
      <JobList
        list={list}
        setState={setRoomState}
        report={reportProblem}
        found={on.has("lost_found") ? foundThing : undefined}
      />
    </div>
  );
}
