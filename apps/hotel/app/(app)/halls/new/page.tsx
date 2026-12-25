import { rows } from "@corex/product/queries";
import { isUuid } from "@corex/product/ids";
import { PageHeader } from "@corex/ui/components/page-header";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Back } from "@/components/bits";
import { EventForm } from "@/components/event-form";
import { must } from "@/lib/action";
import { isDay } from "@/lib/days";
import { getHallList } from "@/lib/event-data";
import { getFeatures, requireFeature } from "@/lib/feature-state";
import { getSettings } from "@/lib/org";
import { DESK } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { getToday } from "@/lib/today";

export const metadata: Metadata = { title: "New event" };

export default async function NewEventPage({
  searchParams,
}: {
  searchParams: Promise<{ day?: string; guest?: string }>;
}) {
  const { supabase } = await requireRoles(DESK);
  await requireFeature("halls");
  must(await supabase.rpc("catch_up"));
  const p = await searchParams;
  const [today, { halls, packages }, { on }, { timezone, baseCurrency }, guest] = await Promise.all(
    [
      getToday(),
      getHallList(),
      getFeatures(),
      getSettings(),
      p.guest && isUuid(p.guest)
        ? supabase
            .from("guests")
            .select("id, name, phone, note")
            .eq("id", p.guest)
            .maybeSingle()
            .then(rows)
        : null,
    ],
  );
  if (halls.length === 0) redirect("/halls");
  const companies = on.has("companies")
    ? await supabase
        .from("companies")
        .select("id, name")
        .eq("active", true)
        .order("name")
        .limit(1000)
        .then(rows)
    : [];
  return (
    <>
      <Back href="/halls">Halls and events</Back>
      <PageHeader title="New event" description="Nothing is saved until you press Save the event" />
      <EventForm
        today={today}
        day={isDay(p.day) && p.day >= today ? p.day : today}
        halls={halls}
        packages={packages}
        companies={companies}
        guest={guest ? { ...guest, stays: 0, last: null } : null}
        timezone={timezone}
        currency={baseCurrency}
      />
    </>
  );
}
