import { greeting, longDay, todayIso } from "@corex/product/format";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { Inbox } from "lucide-react";
import type { Metadata } from "next";
import { AdminDay } from "@/components/home/admin-day";
import { DeskDay } from "@/components/home/desk-day";
import { LabDay } from "@/components/home/lab-day";
import { PharmacyDay } from "@/components/home/pharmacy-day";
import { shortName } from "@/lib/clinic";
import { getFeatures } from "@/lib/feature-state";
import { showOf } from "@/lib/home";
import { getSettings } from "@/lib/org";
import { ADMIN, LAB, PATIENT_LIST, PHARMACIST } from "@/lib/roles";
import { getSession, memberHas } from "@/lib/session";

export const metadata: Metadata = { title: "Dashboard" };

type Props = { searchParams: Promise<{ show?: string }> };

/** Everybody starts with their own work (SPEC.md 8.4, docs/clinic-plan.md H10). */
export default async function DashboardPage({ searchParams }: Props) {
  const session = await getSession();
  const { member } = session;
  const { timezone } = await getSettings();
  if (memberHas(member, ADMIN))
    return (
      <AdminDay session={session} show={showOf((await searchParams).show)} timezone={timezone} />
    );
  if (memberHas(member, PATIENT_LIST)) return <DeskDay session={session} timezone={timezone} />;
  // The Lab and the Pharmacist see their own work only.
  const { on } = await getFeatures();
  const today = todayIso(timezone);
  const title = `${greeting(new Date(), timezone)}, ${shortName(member.displayName)}`;
  const own = { session, title, today, timezone };
  if (memberHas(member, LAB) && on.has("lab_tests")) return <LabDay {...own} />;
  if (memberHas(member, PHARMACIST) && on.has("pharmacy")) return <PharmacyDay {...own} />;
  return (
    <>
      <PageHeader title={title} description={longDay(today)} />
      <EmptyState
        icon={<Inbox />}
        title="Nothing is waiting for you"
        description="New work appears here."
      />
    </>
  );
}
