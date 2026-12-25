import { describe, expect, it } from "vitest";
import {
  activityFilters,
  type Change,
  dayBounds,
  describe as inWords,
  differences,
  mainChange,
  sentence,
} from "./activity";

const change = (c: Partial<Change>): Change => ({
  table: "bookings",
  action: "create",
  count: 1,
  before: null,
  after: null,
  record_id: null,
  booking_id: null,
  booking: null,
  guest: "Samuel Toe",
  room: "101",
  bill_id: null,
  bill: "SG-1002",
  order: null,
  event_id: null,
  event: null,
  ...c,
});
const update = (table: string, before: object, after: object) =>
  sentence(change({ table, action: "update", before: { ...before }, after: { ...after } }));

describe("what somebody did, in a sentence", () => {
  it("a stay, from the booking to the way out", () => {
    expect(sentence(change({ after: { source: "phone" } }))).toBe("booked for Samuel Toe");
    expect(sentence(change({ after: { source: "walk_in" } }))).toBe("took in Samuel Toe");
    expect(update("booking_rooms", { status: "booked" }, { status: "in" })).toBe(
      "checked Samuel Toe into room 101",
    );
    expect(update("booking_rooms", { status: "in" }, { status: "out" })).toBe(
      "checked Samuel Toe out of room 101",
    );
    expect(
      update("booking_rooms", { until_date: "2027-01-16" }, { until_date: "2027-01-18" }),
    ).toBe("changed the stay of Samuel Toe to Mon 18 Jan");
  });

  it("money, with who and how much", () => {
    const paid = { kind: "payment", method: "cash", amount_minor: 9500, currency: "USD" };
    expect(sentence(change({ table: "bill_payments", after: paid }))).toBe(
      "took US$95.00 cash for the bill SG-1002 of Samuel Toe",
    );
    expect(
      sentence(
        change({
          table: "bill_payments",
          after: { ...paid, kind: "refund", amount_minor: -500 },
        }),
      ),
    ).toBe("gave US$5.00 cash back on the bill SG-1002 of Samuel Toe");
    expect(
      sentence(change({ table: "bill_lines", after: { what: "Laundry", reverses_id: "x" } })),
    ).toBe('took "Laundry" off the bill SG-1002 of Samuel Toe');
    expect(
      update(
        "requests",
        { state: "waiting" },
        { state: "refused", kind: "refund", amount_minor: 100 },
      ),
    ).toBe("refused a refund of US$1.00 on the bill SG-1002 of Samuel Toe");
  });

  it("a guest who was forgotten has no name any more", () => {
    expect(sentence(change({ guest: null }))).toBe("booked for a guest");
    expect(sentence(change({ table: "guest_ids", action: "view", guest: null }))).toBe(
      "opened the ID number of a guest",
    );
  });

  it("a table nobody wrote words for is still named", () => {
    expect(sentence(change({ table: "new_things", count: 3 }))).toBe(
      "added 3 records (new things)",
    );
  });
});

it("one step says what matters most", () => {
  const list = [
    change({ table: "guests" }),
    change({ table: "bills" }),
    change({ table: "bill_payments" }),
    change({ table: "booking_rooms", action: "update" }),
  ];
  expect(mainChange(list)?.table).toBe("booking_rooms");
  expect(mainChange([...list, change({ table: "bookings" })])?.table).toBe("bookings");
});

it("shows the old and the new price", () => {
  const c = change({
    table: "room_types",
    action: "update",
    before: { price_minor: 4500, active: true },
    after: { price_minor: 5000, active: true },
  });
  expect(differences(c)).toEqual([{ label: "A night", from: "US$45.00", to: "US$50.00" }]);
});

it("names who did it, also when they have no account", () => {
  const row = { at: "2027-01-15T10:00:00Z", actor_id: null, actor_name: null };
  expect(inWords({ ...row, changes: [change({ after: { source: "online" } })] }).who).toBe(
    "A guest",
  );
  expect(inWords({ ...row, changes: [change({ table: "rooms" })] }).who).toBe("The system");
  expect(inWords({ ...row, actor_id: "x", changes: [] }).who).toBe("Somebody who left");
});

it("ignores filters it does not know", () => {
  expect(
    activityFilters({ from: "x", person: "1", area: "constructor", to: "2027-01-15" }),
  ).toEqual({
    to: "2027-01-15",
  });
});

it("a day starts at midnight where the hotel is", () => {
  expect(dayBounds("2027-01-15", "Africa/Monrovia")).toEqual({
    start: "2027-01-15T00:00:00.000Z",
    end: "2027-01-16T00:00:00.000Z",
  });
  expect(dayBounds("2027-01-15", "America/New_York").start).toBe("2027-01-15T05:00:00.000Z");
});
