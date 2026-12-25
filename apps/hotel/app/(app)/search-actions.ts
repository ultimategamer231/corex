"use server";

import { formatPhone } from "@corex/core/phone";
import { rows } from "@corex/product/queries";
import { cleanSearch, phonePart } from "@corex/product/search";
import type { SearchHit } from "@corex/ui/shell";
import { shortDay, stayWords } from "@/lib/days";
import { getFeatures } from "@/lib/feature-state";
import { DESK } from "@/lib/roles";
import { getSession, memberHas } from "@/lib/session";
import { navFor } from "@/lib/shell";

const MOST = 5;

/** Top bar search: guests, bookings, rooms and the pages of somebody's own menu. */
export async function searchAll(text: string): Promise<SearchHit[]> {
  const term = cleanSearch(text);
  if (term.length < 2) return [];
  const { supabase, member } = await getSession();
  if (!memberHas(member, DESK)) return [];
  const phone = phonePart(term);
  const guestQuery = supabase.from("guests").select("id, name, phone");
  const [{ on }, guests, bookings, rooms, events] = await Promise.all([
    getFeatures(),
    (phone ? guestQuery.ilike("phone", `%${phone}%`) : guestQuery.ilike("name", `%${term}%`))
      .order("name")
      .limit(MOST)
      .then(rows),
    supabase
      .from("booking_list")
      .select("id, number, guest_name, from_date, until_date, day_use")
      .ilike("number", `%${term.replace(" ", "-")}%`)
      .order("from_date", { ascending: false })
      .limit(MOST)
      .then(rows),
    supabase
      .from("rooms")
      .select("id, number, room_types (name)")
      .eq("active", true)
      .ilike("number", `${term}%`)
      .order("number")
      .limit(MOST)
      .then(rows),
    supabase
      .from("event_list")
      .select("id, name, hall_name, starts_at")
      .neq("state", "cancelled")
      .ilike("name", `%${term}%`)
      .order("starts_at", { ascending: false })
      .limit(MOST)
      .then(rows),
  ]);
  const pages = navFor(member.roles, on)
    .filter((n) => n.label.toLowerCase().includes(term.toLowerCase()))
    .map((n) => ({ kind: "page", id: n.href, title: n.label, detail: "Page", href: n.href }));
  return [
    ...guests.map((g) => ({
      kind: "guest",
      id: g.id,
      title: g.name,
      detail: g.phone ? formatPhone(g.phone) : "No phone number",
      href: `/guests/${g.id}`,
    })),
    ...bookings.map((b) => ({
      kind: "booking",
      id: b.id,
      title: `${b.number}, ${b.guest_name}`,
      detail: stayWords(b.from_date ?? "", b.until_date ?? "", b.day_use ?? false),
      href: `/bookings/${b.id}`,
    })),
    ...(on.has("halls") ? events : []).map((e) => ({
      kind: "event",
      id: e.id ?? "",
      title: e.name ?? "",
      detail: `${e.hall_name}, ${shortDay((e.starts_at ?? "").slice(0, 10))}`,
      href: `/halls/${e.id}`,
    })),
    ...rooms.map((r) => ({
      kind: "room",
      id: r.id,
      title: `Room ${r.number}`,
      detail: r.room_types.name,
      href: `/bookings/new?room=${r.id}`,
    })),
    ...pages,
  ];
}
