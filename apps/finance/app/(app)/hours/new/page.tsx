import { todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { HoursForm } from "@/components/hours/form";
import { PageHeader } from "@/components/page-head";
import { hoursAccess } from "@/lib/hours-access";
import { loadLabels } from "@/lib/labels";
import { getSettings } from "@/lib/org";
import { RECORDERS } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.hours;
export const metadata: Metadata = { title: W.add };
type Props = { searchParams: Promise<{ project?: string }> };

export default async function NewHoursPage({ searchParams }: Props) {
  const { supabase, member } = await requireRoles(RECORDERS);
  const [access, { projects }, settings, { project }] = await Promise.all([
    hoursAccess(supabase, member.roles),
    loadLabels(supabase),
    getSettings(),
    searchParams,
  ]);
  if (!access.writes) redirect("/hours");
  const today = todayIso(settings.timezone);
  return (
    <>
      <PageHeader title={W.add} back={{ href: "/hours", label: W.title }} />
      <HoursForm
        id={crypto.randomUUID()}
        people={access.people}
        projects={projects}
        today={today}
        start={{
          employee: access.people?.some((p) => p.id === access.me) ? (access.me ?? "") : "",
          date: today,
          time: "",
          project: isUuid(project) && projects.some((p) => p.id === project) ? project : "",
          billable: false,
          note: "",
        }}
      />
    </>
  );
}
