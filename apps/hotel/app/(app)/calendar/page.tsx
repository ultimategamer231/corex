import { rows, selectAll } from "@corex/product/queries";
import { buttonVariants } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { BedDouble, CalendarPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { type CalendarParams, CalendarView } from "@/components/calendar-view";
import { must } from "@/lib/action";
import { addDays, isDay, weekday } from "@/lib/days";
import { DESK } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { getToday } from "@/lib/today";

export const metadata: Metadata = { title: "Calendar" };

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<CalendarParams>;
}) {
  const { supabase } = await requireRoles(DESK);
  const params = await searchParams;
  must(await supabase.rpc("catch_up"));
  const today = await getToday();
  // Two weeks, starting yesterday: who leaves today is still in view.
  const length = params.days === "28" ? 28 : 14;
  const start = isDay(params.from) ? params.from : addDays(today, -1);
  const day = isDay(params.day) ? params.day : today;
  // The phone shows the week of one night, the computer a longer piece.
  const week = addDays(day, -weekday(day));
  const first = start < week ? start : week;
  const last = [addDays(start, length), addDays(week, 7)].sort().at(-1) ?? start;
  const [rooms, types, nights] = await Promise.all([
    supabase.from("rooms").select("id, number, type_id").eq("active", true).then(rows),
    supabase.from("room_types").select("id, name").order("price_minor").order("name").then(rows),
    selectAll((from, to) =>
      supabase
        .from("room_nights")
        .select(
          "room_id, night, kind, booking_room_id, booking_rooms (booking_id, status, guest_name, day_use, bookings (number, hold_until, guests (name, phone)))",
        )
        .gte("night", addDays(first, -1))
        .lte("night", last)
        .order("room_id")
        .order("night")
        .range(from, to),
    ),
  ]);
  return (
    <>
      <PageHeader
        title="Calendar"
        description="Rooms and who sleeps in them"
        actions={
          <Link href="/bookings/new" className={buttonVariants({ variant: "accent" })}>
            <CalendarPlus aria-hidden="true" />
            New booking
          </Link>
        }
      />
      {rooms.length === 0 ? (
        <EmptyState
          icon={<BedDouble />}
          title="No rooms yet"
          description="The Owner adds the rooms on the page Rooms and prices."
        />
      ) : (
        <CalendarView
          rooms={rooms}
          types={types}
          nights={nights}
          today={today}
          start={start}
          length={length}
          day={day}
          week={week}
          params={params}
        />
      )}
    </>
  );
}
