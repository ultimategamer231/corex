import { rows } from "@corex/product/queries";
import { PageHeader } from "@corex/ui/components/page-header";
import type { Metadata } from "next";
import { must } from "@/lib/action";
import { getPayers } from "@/lib/company-data";
import { addDays, isDay } from "@/lib/days";
import { getSettings } from "@/lib/org";
import { DESK } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { getToday } from "@/lib/today";
import { getOffers } from "../offers";
import { BookingForm } from "./booking-form";

export const metadata: Metadata = { title: "New booking" };

type Params = {
  from?: string;
  until?: string;
  room?: string;
  type?: string;
  guest?: string;
  event?: string;
};
const UUID = /^[0-9a-f-]{36}$/;

export default async function NewBookingPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { supabase } = await requireRoles(DESK);
  const p = await searchParams;
  must(await supabase.rpc("catch_up"));
  const today = await getToday();
  const from = isDay(p.from) && p.from >= today ? p.from : today;
  const until = isDay(p.until) && p.until > from ? p.until : addDays(from, 1);
  const [{ baseCurrency }, offers, payers, rules, room, guest, event] = await Promise.all([
    getSettings(),
    getOffers(from, until, false),
    getPayers(),
    supabase.from("rules").select("weekend_days").single().then(rows),
    p.room && UUID.test(p.room)
      ? supabase
          .from("rooms")
          .select("id, number, type_id")
          .eq("id", p.room)
          .maybeSingle()
          .then(rows)
      : null,
    p.guest && UUID.test(p.guest)
      ? supabase
          .from("guests")
          .select("id, name, phone, note")
          .eq("id", p.guest)
          .maybeSingle()
          .then(rows)
      : null,
    p.event && UUID.test(p.event)
      ? supabase
          .from("events")
          .select("id, name")
          .eq("id", p.event)
          .eq("status", "booked")
          .maybeSingle()
          .then(rows)
      : null,
  ]);
  const stays = guest
    ? rows(
        await supabase
          .from("booking_list")
          .select("from_date")
          .eq("guest_id", guest.id)
          .in("status", ["in", "out"])
          .order("from_date", { ascending: false })
          .limit(1000),
      )
    : [];
  return (
    <>
      <PageHeader
        title="New booking"
        description={
          event
            ? `Rooms for ${event.name}. Nothing is saved until you press Save booking`
            : "Nothing is saved until you press Save booking"
        }
      />
      <BookingForm
        today={today}
        first={{
          from,
          until,
          type: p.type,
          room: room ? { id: room.id, number: room.number, type: room.type_id } : undefined,
        }}
        offers={offers}
        weekend={rules.weekend_days.join("")}
        currency={baseCurrency}
        payers={payers}
        event={event?.id}
        guest={guest ? { ...guest, stays: stays.length, last: stays[0]?.from_date ?? null } : null}
      />
    </>
  );
}
