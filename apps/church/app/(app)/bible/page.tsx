import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { PageHeader } from "@corex/ui/components/page-header";
import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import { StaffBible } from "@/components/staff-bible";
import { getBranches } from "@/lib/branches";
import { shortDay } from "@/lib/door";
import type { EventRow } from "@/lib/events";
import { departmentsToWrite } from "@/lib/messages-data";
import { getSettings } from "@/lib/org";
import { OFFICE } from "@/lib/roles";
import { getSession, memberHas } from "@/lib/session";
import { plusDays } from "@/lib/souls";

export const metadata: Metadata = { title: "Bible" };

/** For everybody who signs in. The office can also use a passage (CHU-22). */
export default async function BiblePage() {
  const { supabase, member } = await getSession();
  const office = memberHas(member, OFFICE);
  const [settings, branches] = await Promise.all([getSettings(), getBranches()]);
  const today = todayIso(settings.timezone);
  const soon = office
    ? supabase
        .rpc("event_list", { p_from: today, p_until: plusDays(today, 90) })
        .eq("cancelled", false)
    : null;
  const [events, departments] = await Promise.all([
    soon
      ? (branches.current ? soon.eq("branch_id", branches.current.id) : soon)
          .order("event_date")
          .order("starts_at")
          .order("id")
          .limit(60)
          .then(rows)
          .then((r) => r as EventRow[])
      : [],
    office ? departmentsToWrite(supabase, branches) : [],
  ]);
  return (
    <>
      <PageHeader title="Bible" description="King James Version, works without internet" />
      <StaffBible
        office={office}
        events={events.map((e) => ({
          id: e.id,
          name: `${e.name}, ${shortDay(e.event_date)}`,
          reading: e.reading,
        }))}
        departments={departments}
        branches={branches}
        messageId={randomUUID()}
      />
    </>
  );
}
