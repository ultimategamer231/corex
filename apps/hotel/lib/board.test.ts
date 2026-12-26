import { describe, expect, it } from "vitest";
import {
  arrivals,
  type BoardRoom,
  freeTonight,
  lateness,
  leaving,
  notReady,
  roomLook,
} from "./board";

const TODAY = "2027-01-15";
const room = (number: string, more: Partial<BoardRoom> = {}): BoardRoom => ({
  id: number,
  number,
  type_id: "t",
  type_name: "Standard",
  floor: 1,
  state: "clean",
  blocked_tonight: false,
  open_problems: 0,
  stay_id: null,
  stay_booking: null,
  stay_guest: null,
  stay_until: null,
  stay_day_use: null,
  leave_by: null,
  next_id: null,
  next_booking: null,
  next_number: null,
  next_guest: null,
  next_from: null,
  next_until: null,
  next_day_use: null,
  next_at: null,
  next_waiting: null,
  repair_id: null,
  repair_what: null,
  repair_until: null,
  ...more,
});

describe("the room board", () => {
  it("says what a room is now", () => {
    const stay = { stay_id: "s", stay_until: "2027-01-17", stay_day_use: false };
    expect(roomLook(room("1", stay), TODAY)).toBe("in");
    expect(roomLook(room("1", { ...stay, stay_until: TODAY }), TODAY)).toBe("leave");
    expect(roomLook(room("1", { ...stay, stay_until: "2027-01-14" }), TODAY)).toBe("leave");
    expect(roomLook(room("1", { ...stay, stay_until: TODAY, stay_day_use: true }), TODAY)).toBe(
      "leave",
    );
    expect(roomLook(room("1", { state: "dirty" }), TODAY)).toBe("dirty");
    expect(roomLook(room("1", { state: "dirty", repair_id: "r" }), TODAY)).toBe("repair");
  });

  it("counts a room as free tonight only when nobody has it", () => {
    const leaves = { stay_id: "s", stay_until: TODAY, stay_day_use: false };
    expect(freeTonight(room("1"), TODAY)).toBe(true);
    expect(freeTonight(room("1", leaves), TODAY)).toBe(true);
    expect(freeTonight(room("1", { ...leaves, stay_day_use: true }), TODAY)).toBe(false);
    expect(freeTonight(room("1", { next_id: "n" }), TODAY)).toBe(false);
    expect(freeTonight(room("1", { blocked_tonight: true }), TODAY)).toBe(false);
  });

  it("puts the rooms of one booking together, the earliest first", () => {
    const next = (booking: string, at: string | null) => ({
      next_id: "n",
      next_booking: booking,
      next_guest: booking,
      next_at: at,
    });
    const list = arrivals([
      room("101", next("Late", null)),
      room("102", next("Wedding", "16:00:00")),
      room("103", next("Wedding", "16:00:00")),
      room("104"),
    ]);
    expect(list.map((a) => [a.guest, a.at, a.rooms.length])).toEqual([
      ["Wedding", "16:00", 2],
      ["Late", null, 1],
    ]);
    expect(notReady(room("1", { state: "cleaning" }))).toBe("Being cleaned");
    expect(leaving([room("1")], TODAY)).toEqual([]);
  });

  it("says how late somebody is", () => {
    const at = new Date("2027-01-15T14:20:00Z");
    expect(lateness("2027-01-15T12:00:00Z", at)).toBe("2 hours late");
    expect(lateness("2027-01-15T14:00:00Z", at)).toBe("20 minutes late");
    expect(lateness("2027-01-15T18:00:00Z", at)).toBeNull();
  });
});
