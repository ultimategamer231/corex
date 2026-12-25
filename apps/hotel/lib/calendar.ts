import type { BookingState } from "./bookings";
import { bookingState } from "./bookings";
import { addDays } from "./days";

export type NightRow = {
  room_id: string;
  night: string;
  kind: string;
  booking_room_id: string | null;
  booking_rooms: {
    booking_id: string;
    status: string;
    guest_name: string | null;
    day_use: boolean;
    bookings: {
      number: string;
      hold_until: string | null;
      guests: { name: string; phone: string | null };
    };
  } | null;
};

export type BarState = BookingState | "repair" | "kept";

export type Bar = {
  key: string;
  roomId: string;
  /** First night, and the day after the last one. */
  from: string;
  until: string;
  state: BarState;
  name: string;
  phone: string | null;
  bookingId: string | null;
  number: string | null;
  dayUse: boolean;
};

export const BAR_LABEL: Record<BarState, string> = {
  in: "Here now",
  booked: "Booked",
  waiting: "Waits for the deposit",
  out: "Has left",
  cancelled: "Cancelled",
  no_show: "Did not come",
  repair: "Under repair",
  kept: "Kept for walk-in guests",
};

/** Nights in a row that belong together, in the order of `rows` (room, then night). */
export function barsOf(rows: readonly NightRow[]): Bar[] {
  const bars: Bar[] = [];
  for (const r of rows) {
    const last = bars.at(-1);
    const key = `${r.room_id} ${r.booking_room_id ?? r.kind}`;
    if (last && last.key.startsWith(key) && last.until === r.night) {
      last.until = addDays(r.night, 1);
      continue;
    }
    const b = r.booking_rooms;
    bars.push({
      key: `${key} ${r.night}`,
      roomId: r.room_id,
      from: r.night,
      until: addDays(r.night, 1),
      state: b
        ? bookingState(b.status, b.bookings.hold_until)
        : r.kind === "repair"
          ? "repair"
          : "kept",
      name: b ? (b.guest_name ?? b.bookings.guests.name) : "",
      phone: b?.bookings.guests.phone ?? null,
      bookingId: b?.booking_id ?? null,
      number: b?.bookings.number ?? null,
      dayUse: b?.day_use ?? false,
    });
  }
  return bars;
}

/** Taken nights: `room night` pairs, for counting what is free. */
export const takenSet = (rows: readonly NightRow[]) =>
  new Set(rows.map((r) => `${r.room_id} ${r.night}`));

/** A name that fits: the whole one, or the last name when there is one night's space. */
export function shortName(name: string, nights: number): string {
  const words = name.split(" ");
  return nights <= 1 && words.length === 2 ? (words[1] ?? name) : name;
}
