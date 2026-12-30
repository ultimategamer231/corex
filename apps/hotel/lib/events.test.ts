import { describe, expect, it } from "vitest";
import {
  blocksOf,
  eventBadge,
  eventCost,
  HALF_HOURS,
  inBillOrder,
  localEnd,
  localTime,
  momentWords,
  setupDays,
  whenWords,
} from "./events";

const TZ = "Africa/Monrovia";
const wedding = {
  setup_from: "2027-01-15T18:00:00+00:00",
  starts_at: "2027-01-16T12:00:00+00:00",
  ends_at: "2027-01-17T00:00:00+00:00",
  clear_until: "2027-01-17T09:00:00+00:00",
};

describe("times of an event", () => {
  it("reads them on the clock of the hotel", () => {
    expect(localTime("2027-01-16T23:30:00Z", "Africa/Lagos")).toEqual({
      day: "2027-01-17",
      time: "00:30",
    });
    expect(localEnd("2027-01-17T00:00:00Z", TZ)).toEqual({ day: "2027-01-16", time: "24:00" });
    expect(HALF_HOURS.slice(0, 3)).toEqual(["00:00", "00:30", "01:00"]);
    expect(HALF_HOURS.at(-1)).toBe("23:30");
  });
  it("names the day of a moment by the clock, also in the night before the hotel's day begins", () => {
    const sent = "2026-12-30T04:56:00Z";
    const words = (now?: string) => momentWords(sent, TZ, now ? new Date(now) : undefined);
    expect(words("2026-12-30T04:57:00Z")).toBe("Today, 04:56");
    expect(words("2026-12-31T00:01:00Z")).toBe("Wed 30 Dec, 04:56");
    expect(words("2026-12-29T23:59:00Z")).toBe("Tomorrow, 04:56");
    expect(words()).toBe("Wed 30 Dec, 04:56");
    // Half past midnight in Lagos is still the evening before in Monrovia.
    expect(
      momentWords("2026-12-29T23:30:00Z", "Africa/Lagos", new Date("2026-12-29T23:40:00Z")),
    ).toBe("Today, 00:30");
  });
  it("says them in words", () => {
    const words = (from: string, until: string, today?: string) =>
      whenWords(from, until, TZ, today);
    expect(words(wedding.starts_at, wedding.ends_at)).toBe("Sat 16 Jan, 12:00 to 24:00");
    expect(words(wedding.setup_from, wedding.clear_until)).toBe(
      "Fri 15 Jan, 18:00 to Sun 17 Jan, 09:00",
    );
    expect(words(wedding.starts_at, wedding.ends_at, "2027-01-16")).toBe("Today, 12:00 to 24:00");
    expect(words(wedding.starts_at, wedding.ends_at, "2027-01-15")).toBe(
      "Tomorrow, 12:00 to 24:00",
    );
  });
  it("says the year of another year", () => {
    expect(whenWords(wedding.starts_at, wedding.ends_at, TZ, "2026-12-25")).toBe(
      "Sat 16 January 2027, 12:00 to 24:00",
    );
  });
  it("puts them on the right days, with setting up on days of its own", () => {
    const days = ["2027-01-14", "2027-01-15", "2027-01-16", "2027-01-17"];
    const blocks = blocksOf([wedding], days, TZ);
    expect([...blocks.values()].map((b) => b.map((x) => [x.setup, x.time, x.blocked]))).toEqual([
      [],
      [[true, "18:00 to 24:00", null]],
      [[false, "12:00 to 24:00", "00:00 to 24:00"]],
      [[true, "00:00 to 09:00", null]],
    ]);
  });
});

describe("what an event costs before it is saved", () => {
  const at = (day: string, time: string) => ({ day: `2027-01-${day}`, time });
  const base = {
    prices: { hour: 6000, day: 50_000, setup: 5000 },
    setup: at("23", "12:00"),
    start: at("23", "12:00"),
    end: at("23", "22:30"),
    clear: at("23", "22:30"),
    people: 100,
    packages: [
      { name: "Buffet", perGuest: true, price: 1200, count: 1 },
      { name: "Sound system", perGuest: false, price: 7500, count: 2 },
    ],
  };
  const sum = (o: Parameters<typeof eventCost>[0]) => eventCost(o).reduce((t, l) => t + l.minor, 0);
  it("counts hours, days and packages as the database does", () => {
    expect(eventCost({ ...base, by: "hour" }).map((l) => l.minor)).toEqual([
      63_000, 120_000, 15_000,
    ]);
    expect(sum({ ...base, by: "day", packages: [] })).toBe(50_000);
    expect(
      sum({ ...base, by: "day", end: at("24", "13:00"), clear: at("24", "13:00"), packages: [] }),
    ).toBe(100_000);
    expect(sum({ ...base, by: "hour", end: base.start })).toBe(0);
  });
  it("counts days for setting up, and midnight belongs to the day before", () => {
    expect(setupDays({ ...base, setup: at("22", "08:00"), clear: at("24", "08:00") })).toBe(2);
    expect(setupDays({ ...base, clear: at("23", "24:00") })).toBe(0);
    expect(setupDays({ ...base, clear: at("24", "00:00") })).toBe(0);
    expect(sum({ ...base, by: "day", setup: at("22", "08:00"), packages: [] })).toBe(55_000);
  });
});

describe("the lines of a bill", () => {
  it("come in the order somebody reads them", () => {
    const line = (kind: string, what: string) => ({ kind, what });
    const names = inBillOrder([
      line("discount", "Friend"),
      line("extra", "Tent"),
      line("package", "Buffet"),
      line("hall", "Hall, setting up and clearing"),
      line("hall", "Hall, Sat 16 Jan"),
    ]).map((l) => l.what);
    expect(names).toEqual([
      "Hall, Sat 16 Jan",
      "Hall, setting up and clearing",
      "Buffet",
      "Tent",
      "Friend",
    ]);
  });
});

describe("what a list says about an event", () => {
  const e = {
    state: "booked",
    company_id: null,
    pay_by: "2027-01-16",
    total_minor: 1000,
    paid_minor: 0,
  };
  const text = (change: object, today = "2027-01-15") =>
    eventBadge({ ...e, ...change }, today, (m) => `$${m}`).text;
  it("says what is still to pay, and when", () => {
    expect(text({})).toBe("$1000 due tomorrow");
    expect(text({}, "2027-01-16")).toBe("$1000 due today");
    expect(text({}, "2027-01-17")).toBe("$1000 overdue");
    expect(text({}, "2027-01-02")).toBe("$1000 due Sat 16 Jan");
    expect(text({ paid_minor: 1000 })).toBe("Paid");
    expect(text({ company_id: "x" })).toBe("Monthly invoice");
    expect(text({ state: "waiting" })).toBe("Waits for the deposit");
    expect(text({ state: "cancelled" })).toBe("Cancelled");
  });
});
