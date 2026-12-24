import { describe, expect, it } from "vitest";
import { dayOfStay, freeBeds, leavingBadge, leavingText, waitText, type Ward } from "./wards";

describe("dayOfStay", () => {
  it("counts the day of coming as day 1, by the clock of the hospital", () => {
    expect(dayOfStay("2026-12-23T23:30:00Z", "2026-12-23", "Africa/Monrovia")).toBe(1);
    expect(dayOfStay("2026-12-23T23:30:00Z", "2026-12-24", "Africa/Monrovia")).toBe(2);
    expect(dayOfStay("2026-12-21T09:00:00Z", "2026-12-23", "Africa/Monrovia")).toBe(3);
    // In Nairobi it was the 24th already.
    expect(dayOfStay("2026-12-23T23:30:00Z", "2026-12-24", "Africa/Nairobi")).toBe(1);
  });
});

describe("waitText", () => {
  it("says it in one unit", () => {
    const now = new Date("2026-12-23T12:00:00Z");
    expect(waitText("2026-12-23T12:00:10Z", now)).toBe("1 minute");
    expect(waitText("2026-12-23T11:35:00Z", now)).toBe("25 minutes");
    expect(waitText("2026-12-23T10:59:00Z", now)).toBe("1 hour");
    expect(waitText("2026-12-20T12:00:00Z", now)).toBe("3 days");
  });
});

describe("leaving", () => {
  it("says it before and after, and less on the board", () => {
    expect(leavingText("against_advice")).toBe("Against medical advice");
    expect(leavingText("home", true)).toBe("Went home");
    expect(leavingText(null)).toBe("");
    expect(leavingBadge("home")).toBe("Going home");
    expect(leavingBadge("died")).toBe("Leaving");
    expect(leavingBadge(null)).toBeNull();
  });
});

describe("freeBeds", () => {
  const bed = (name: string, ward_id: string, cleaning_since: string | null = null) => ({
    id: name,
    name,
    ward_id,
    cleaning_since,
  });
  const wards: Ward[] = [
    { id: "w", name: "Women", price: null, beds: [bed("W1", "w"), bed("W2", "w", "2026")] },
    { id: "m", name: "Men", price: null, beds: [bed("M1", "m")] },
    { id: "c", name: "Children", price: null, beds: [bed("C1", "c")] },
  ];
  it("leaves out beds in use and beds being cleaned, the wanted ward first", () => {
    const free = freeBeds(wards, [{ bed: { id: "M1", name: "M1", wards: null } }], "c");
    expect(free.map((w) => [w.id, w.beds.map((b) => b.name)])).toEqual([
      ["c", ["C1"]],
      ["w", ["W1"]],
    ]);
  });
});
