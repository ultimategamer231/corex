import { rows } from "@corex/product/queries";
import { isUuid } from "@corex/product/ids";
import { PageHeader } from "@corex/ui/components/page-header";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Back } from "@/components/bits";
import { EventForm } from "@/components/event-form";
import { must } from "@/lib/action";
import { getHallList } from "@/lib/event-data";
import { localEnd, localTime } from "@/lib/events";
import { requireFeature } from "@/lib/feature-state";
import { getSettings } from "@/lib/org";
import { DESK } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { getToday } from "@/lib/today";

export const metadata: Metadata = { title: "Change the event" };

export default async function ChangeEventPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(DESK);
  await requireFeature("halls");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  must(await supabase.rpc("catch_up"));
  const [today, { timezone, baseCurrency }, event] = await Promise.all([
    getToday(),
    getSettings(),
    supabase
      .from("events")
      .select(
        "*, guests (id, name, phone, note), companies (id, name), event_choices (package_id, count, price_minor)",
      )
      .eq("id", id)
      .maybeSingle()
      .then(rows),
  ]);
  if (!event) notFound();
  if (event.status === "cancelled" || new Date(event.ends_at) <= new Date())
    redirect(`/halls/${id}`);
  const { halls, packages } = await getHallList({
    hall: event.hall_id,
    packages: event.event_choices.map((c) => c.package_id),
  });
  return (
    <>
      <Back href={`/halls/${id}`}>{event.name}</Back>
      <PageHeader title="Change the event" description={`${event.name}, ${event.number}`} />
      <EventForm
        today={today}
        day={today}
        halls={halls}
        packages={packages}
        guest={{ ...event.guests, stays: 0, last: null }}
        event={{
          id,
          name: event.name,
          hall: event.hall_id,
          by: event.price_by === "hour" ? "hour" : "day",
          price: event.price_minor,
          setupPrice: event.setup_minor,
          setup: localTime(event.setup_from, timezone),
          start: localTime(event.starts_at, timezone),
          end: localEnd(event.ends_at, timezone),
          clear: localEnd(event.clear_until, timezone),
          people: event.people,
          packages: event.event_choices.map((c) => ({
            id: c.package_id,
            count: c.count,
            price: c.price_minor,
          })),
          tables: event.tables,
          food_at: event.food_at,
          pay_by: event.pay_by,
          note: event.note,
          company: event.companies,
        }}
        timezone={timezone}
        currency={baseCurrency}
      />
    </>
  );
}
