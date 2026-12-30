import { describe, expect, it } from "vitest";
import { dayIn, type DeviceFile, isOver, nextNumber, renumber, rightTime, silence } from "./line";

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-30T10:00:00Z");
const device = (over: Partial<DeviceFile> = {}): DeviceFile => ({
  id: "d",
  name: "Shop phone",
  state: "allowed",
  series: "B",
  numbers: "device",
  holds: false,
  invoice: 7,
  single: null,
  keepDays: 7,
  offset: 0,
  newest: NOW,
  heard: NOW,
  people: {},
  ...over,
});

describe("the clock of a device (FIN-43)", () => {
  it("corrects a clock that is wrong, and never goes back", () => {
    expect(rightTime(device({ offset: 3 * DAY }), NOW - 3 * DAY)).toBe(NOW);
    // Put back by a year to keep the copy longer: the newest time ever seen still counts.
    expect(rightTime(device(), NOW - 365 * DAY)).toBe(NOW);
  });
  it("removes the copy after the days of the client, and warns before", () => {
    expect(isOver(device(), NOW + 7 * DAY)).toBe(false);
    expect(isOver(device(), NOW + 7 * DAY + 1)).toBe(true);
    expect(isOver(device({ newest: NOW + 8 * DAY }), NOW)).toBe(true);
    expect([1, 2, 7].map((d) => silence(device(), NOW + d * DAY))).toEqual([
      "fine",
      "warn",
      "file",
    ]);
  });
  it("knows the day in the business, not the one of the phone", () => {
    expect(dayIn("Africa/Monrovia", Date.parse("2026-12-31T23:59:00Z"))).toBe("2026-12-31");
    expect(dayIn("Africa/Nairobi", Date.parse("2026-12-31T21:00:00Z"))).toBe("2027-01-01");
  });
});

describe("invoice numbers (FIN-18)", () => {
  it("goes on in its own series", () => {
    expect(nextNumber(device())).toEqual({ series: "B", number: 8 });
  });
  it("gives a number of the one series only while it holds it", () => {
    expect(nextNumber(device({ numbers: "one" }))).toBeNull();
    // It asked the server and has no answer yet: the server may be giving numbers now.
    expect(nextNumber(device({ numbers: "one", holds: true }))).toBeNull();
    expect(nextNumber(device({ numbers: "one", holds: true, single: 41 }))).toEqual({
      series: "",
      number: 42,
    });
  });
});

it("closes a gap in the line without changing the order (FIN-38)", () => {
  const line = [
    { id: "c", seq: 9 },
    { id: "a", seq: 5 },
    { id: "b", seq: 7 },
  ];
  expect(renumber(line, 3)).toEqual([
    { id: "a", seq: 3 },
    { id: "b", seq: 4 },
    { id: "c", seq: 5 },
  ]);
});
