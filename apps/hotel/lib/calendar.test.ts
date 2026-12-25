import { describe, expect, it } from "vitest";
import { barsOf, type NightRow, shortName } from "./calendar";

const night = (room: string, day: string, booking: string | null, status = "booked"): NightRow => ({
  room_id: room,
  night: day,
  kind: booking ? "booking" : "repair",
  booking_room_id: booking,
  booking_rooms: booking
    ? {
        booking_id: `b-${booking}`,
        status,
        guest_name: null,
        day_use: false,
        bookings: {
          number: "CG-1001",
          hold_until: null,
          guests: { name: "Patience Nimely", phone: null },
        },
      }
    : null,
});

describe("calendar bars", () => {
  it("joins nights in a row, and starts again after a gap, a new guest or another room", () => {
    const bars = barsOf([
      night("101", "2027-01-14", "a"),
      night("101", "2027-01-15", "a"),
      night("101", "2027-01-16", "b"),
      night("101", "2027-01-20", "b"),
      night("102", "2027-01-21", null),
      night("102", "2027-01-22", null),
    ]);
    expect(bars.map((b) => [b.roomId, b.from, b.until, b.state])).toEqual([
      ["101", "2027-01-14", "2027-01-16", "booked"],
      ["101", "2027-01-16", "2027-01-17", "booked"],
      ["101", "2027-01-20", "2027-01-21", "booked"],
      ["102", "2027-01-21", "2027-01-23", "repair"],
    ]);
  });

  it("shortens a name only where there is no space", () => {
    expect(shortName("Patience Nimely", 1)).toBe("Nimely");
    expect(shortName("Patience Nimely", 2)).toBe("Patience Nimely");
    expect(shortName("Kpadeh wedding party", 1)).toBe("Kpadeh wedding party");
  });
});
