import { describe, expect, it } from "vitest";
import type { BoardRoom } from "@/lib/board";
import {
  deskNow,
  jobsNow,
  lastReceipt,
  lateFee,
  mustPay,
  nightsNow,
  receiptNumber,
  usable,
} from "./state";
import { atTime, dayOf } from "./time";
import type { CopyStay, DeskCopy, Work, WorkData, WorkKind } from "./types";

const TODAY = "2027-01-15";
const TZ = "Africa/Monrovia";
const at = (time: string, day = TODAY) => new Date(`${day}T${time}:00Z`);

const room = (number: string): BoardRoom => ({
  id: `r${number}`,
  number,
  type_id: "standard",
  type_name: "Standard",
  floor: 0,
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
});

const stay = (id: string, more: Partial<CopyStay>): CopyStay => ({
  id,
  booking: `b-${id}`,
  number: "B-0001",
  guest: id,
  phone: null,
  room: "r101",
  from: TODAY,
  until: "2027-01-16",
  day_use: false,
  status: "booked",
  waiting: false,
  leave_by: null,
  arrives_at: "15:00",
  adults: 1,
  children: 0,
  night_price: 4500,
  nights: [{ night: TODAY, price: 4500 }],
  ...more,
});

const bill = (id: string) => ({
  id: `bill-${id}`,
  booking: `b-${id}`,
  currency: "USD" as const,
  open_rooms: 1,
  lines: [],
  payments: [],
});

/** 101: Ama leaves today. 102: Ben comes today. 103 is kept for this computer. */
const copy = (more: Partial<DeskCopy> = {}): DeskCopy => ({
  kind: "desk",
  day: TODAY,
  at: at("09:00").toISOString(),
  stamp: "1",
  version: 1,
  timezone: TZ,
  org: "Sample Guesthouse",
  currency: "USD",
  rules: {
    day_starts: "04:00:00",
    check_in_from: "14:00:00",
    check_out_until: "12:00:00",
    late_until: "18:00:00",
    late_percent: 50,
    day_use_hours: 6,
  },
  computer: { number: 1, name: "Front desk", last_receipt: 30 },
  rate: 190,
  types: [{ id: "standard", name: "Standard", sleeps: 2, price: 4500 }],
  extras: [{ id: "x1", name: "Breakfast", price: 800 }],
  rooms: [room("101"), room("102"), room("103")],
  kept: ["r103"],
  cleaning: [],
  stays: [
    stay("ama", {
      status: "in",
      from: "2027-01-14",
      until: TODAY,
      nights: [{ night: "2027-01-14", price: 4500 }],
    }),
    stay("ben", { room: "r102" }),
  ],
  bills: [bill("ama"), bill("ben")],
  nights: [
    {
      room: "r102",
      night: TODAY,
      kind: "booking",
      stay: "ben",
      status: "booked",
      name: "ben",
      waiting: false,
    },
    {
      room: "r103",
      night: TODAY,
      kind: "kept",
      stay: null,
      status: null,
      name: null,
      waiting: null,
    },
  ],
  ...more,
});

let n = 0;
const work = <K extends WorkKind>(kind: K, data: WorkData[K], time = "10:00"): Work =>
  ({ id: `w${++n}`, kind, at: at(time).toISOString(), data }) as Work;
const walkIn = work("walk_in", {
  booking: "b-new",
  guest: "g-new",
  name: "Cole",
  phone: null,
  messages: false,
  room: "r103",
  adults: 1,
  children: 0,
  told: 4500,
});
const pay = (booking: string, amount: number, receipt: string, more = {}) =>
  work("payment", {
    booking,
    stay: null,
    receipt,
    method: "cash",
    currency: "USD",
    amount,
    reference: null,
    rate: null,
    ...more,
  });

describe("the clock of the hotel", () => {
  it("starts a new day when the house says so", () => {
    expect(dayOf(at("03:59"), TZ, "04:00")).toBe("2027-01-14");
    expect(dayOf(at("04:00"), TZ, "04:00")).toBe(TODAY);
    expect(atTime(TODAY, "12:00:00", TZ)).toEqual(at("12:00"));
    expect(atTime(TODAY, "12:00", "Asia/Kolkata")).toEqual(at("06:30"));
  });
  it("does not work with a list that is too old", () => {
    expect(usable(copy(), at("20:00", "2027-01-16"))).toBe(true);
    expect(usable(copy(), at("22:00", "2027-01-16"))).toBe(false);
  });
});

describe("the desk without internet", () => {
  it("shows a guest who was checked in here, and puts the first night on the bill", () => {
    const w = [work("check_in", { booking: "b-ben", stay: "ben", room: "r102" })];
    const desk = deskNow(copy(), w, at("11:00"));
    expect(desk.rooms[1]).toMatchObject({ stay_guest: "ben", next_guest: null });
    expect(desk.bills.get("b-ben")).toMatchObject({ charged: 4500, balance: 4500, coming: 0 });
  });

  it("gives a kept room to one guest only, and only on its own night", () => {
    expect(deskNow(copy(), [], at("11:00")).kept.map((r) => r.number)).toEqual(["103"]);
    const after = deskNow(copy(), [walkIn], at("11:00"));
    expect(after.kept).toEqual([]);
    expect(after.rooms[2]).toMatchObject({ stay_guest: "Cole", stay_until: "2027-01-16" });
    expect(after.bills.get("b-new")?.balance).toBe(4500);
    expect(nightsNow(after).filter((x) => x.room_id === "r103")).toHaveLength(1);
    // The next day the room may belong to somebody else.
    expect(deskNow(copy(), [], at("05:00", "2027-01-16")).kept).toEqual([]);
  });

  it("says that every other room needs the internet", () => {
    const { rooms } = deskNow(copy(), [], at("11:00"));
    expect(rooms.map((r) => r.kept_why)).toEqual([
      "Needs the internet",
      "Needs the internet",
      null,
    ]);
  });

  it("counts cash at once and mobile money only when it was found", () => {
    const w = [
      walkIn,
      pay("b-new", 380_000, "D1-0031", { currency: "LRD", rate: 190 }),
      pay("b-new", 2500, "D1-0032", { method: "mobile_money", reference: "MP1" }),
    ];
    const b = deskNow(copy(), w, at("11:00")).bills.get("b-new");
    expect(b).toMatchObject({ paid: 2000, toCheck: 2500, balance: 2500 });
    expect(mustPay(b)).toBe(2500);
  });

  it("uses a line only once when the list already knows it", () => {
    const paid = pay("b-ama", 4500, "D1-0031");
    const known = copy({
      bills: [
        {
          ...bill("ama"),
          payments: [
            {
              id: "from-the-server",
              receipt: "D1-0031",
              method: "cash",
              currency: "USD",
              amount: 4500,
              counts: 4500,
              state: "counted",
              at: paid.at,
            },
          ],
        },
      ],
    });
    expect(deskNow(known, [paid], at("11:00")).bills.get("b-ama")?.paid).toBe(4500);
  });

  it("takes a guest who left off the board and keeps what was on the bill", () => {
    const w = [
      work("extra", {
        booking: "b-ama",
        stay: "ama",
        extra: "x1",
        count: 2,
        what: null,
        amount: null,
        told: 1600,
      }),
      pay("b-ama", 6100, "D1-0031"),
      work("check_out", { booking: "b-ama", stay: "ama", late_reason: null }, "10:30"),
    ];
    const desk = deskNow(copy(), w, at("11:00"));
    expect(desk.rooms[0]).toMatchObject({ stay_id: null, state: "dirty" });
    expect(desk.stays.map((s) => s.id)).toEqual(["ben"]);
    expect(desk.bills.get("b-ama")).toMatchObject({ charged: 6100, balance: 0, open_rooms: 0 });
    expect(jobsNow([], w, desk).map((j) => j.number)).toEqual(["101"]);
  });

  it("lets a room leave before the last one without paying", () => {
    const b = deskNow(copy(), [], at("11:00")).bills.get("b-ama");
    expect(mustPay(b)).toBe(4500);
    expect(mustPay(b && { ...b, open_rooms: 2 })).toBe(0);
  });
});

describe("leaving late, the same price as the database asks", () => {
  const c = copy();
  const ama = c.stays[0] as CopyStay;
  it.each([
    ["12:00", null],
    ["12:01", 2250],
    ["17:59", 2250],
    ["18:00", 4500],
  ])("at %s", (time, amount) => {
    expect(lateFee(c, ama, undefined, at(time))?.amount ?? null).toBe(amount);
  });
  it("counts whole nights for a guest who stayed longer", () => {
    expect(lateFee(c, ama, undefined, at("11:00", "2027-01-16"))).toMatchObject({ amount: 4500 });
    expect(lateFee(c, ama, undefined, at("13:00", "2027-01-16"))).toMatchObject({ amount: 6750 });
  });
  it("asks only once", () => {
    const w = [work("late", { booking: "b-ama", stay: "ama" }, "13:00")];
    const b = deskNow(c, w, at("13:05")).bills.get("b-ama");
    expect(b?.charged).toBe(4500 + 2250);
    expect(lateFee(c, ama, b, at("13:05"))).toBeNull();
  });
});

describe("a guest of a company without internet (HOT-06)", () => {
  const company = {
    name: "Rivercess Water",
    room: true,
    extras: ["x1"],
    food: true,
    food_a_day: 2000,
    food_left: 1500,
    guest_parts: ["Beer"],
  };
  const eats = (count: number, time: string, day = TODAY): Work => ({
    ...work("order", {
      order: `o${time}${day}`,
      place: "Bar",
      items: [{ id: `l${time}${day}`, item: "rice", count, told: 1000 }],
      pay: null,
      stay: "ama",
    }),
    at: at(time, day).toISOString(),
  });
  const now = (jobs: Work[], time = "12:30", day = TODAY) =>
    deskNow(
      copy({
        stays: [
          stay("ama", {
            status: "in",
            company,
            until: "2027-01-18",
            nights: [TODAY, "2027-01-16", "2027-01-17"].map((night) => ({ night, price: 4500 })),
          }),
        ],
        bar: {
          currency: "USD",
          rate: 190,
          menu: [{ id: "rice", part: "Mains", name: "Rice", price_minor: 1000, sold_out: false }],
          signing: [],
          orders: [],
        },
      }),
      jobs,
      at(time, day),
    ).bills.get("b-ama");

  it("does not ask the guest for the room or for what the company pays", () => {
    const b = now([
      work("extra", {
        booking: "b-ama",
        stay: "ama",
        extra: "x1",
        count: 1,
        what: null,
        amount: null,
        told: 800,
      }),
    ]);
    expect(b).toMatchObject({ charged: 0, balance: 0, coming: 0 });
    expect(b?.lines.map((l) => [l.kind, l.company])).toEqual([
      ["night", true],
      ["extra", true],
    ]);
    expect(mustPay(b)).toBe(0);
  });

  it("asks the guest for what the company does not pay", () => {
    const b = now([
      work("extra", {
        booking: "b-ama",
        stay: "ama",
        extra: null,
        count: 1,
        what: "A broken glass",
        amount: 300,
        told: 300,
      }),
    ]);
    expect(b?.balance).toBe(300);
  });

  it("counts the food of one day together, and starts again on the next day", () => {
    expect(now([eats(1, "10:00")])?.balance).toBe(0);
    expect(now([eats(1, "10:00"), eats(1, "11:00")])?.balance).toBe(500);
    const both = [eats(1, "10:00"), eats(1, "11:00"), eats(3, "10:30", "2027-01-16")];
    expect(now(both, "11:00", "2027-01-16")?.balance).toBe(500 + 1000);
  });
});

describe("the numbers of receipts", () => {
  it("never uses a number twice, whoever remembers it", () => {
    const w = [pay("b-ama", 1, "D1-0033")];
    expect(lastReceipt(copy(), [], 0)).toBe(30);
    expect(lastReceipt(copy(), w, 0)).toBe(33);
    expect(lastReceipt(copy(), w, 35)).toBe(35);
    expect(receiptNumber(1, 31)).toBe("D1-0031");
    expect(receiptNumber(2, 12345)).toBe("D2-12345");
  });
});

describe("a housekeeper's phone", () => {
  it("takes a clean room off the list", () => {
    const job = {
      room_id: "r1",
      number: "1",
      type_name: "Standard",
      floor: 0,
      state: "dirty",
      mine: false,
      busy: false,
      needed_by: null,
      open_problems: 0,
    };
    const said = (state: "clean" | "cleaning") => [work("clean", { room: "r1", state })];
    expect(jobsNow([job], said("cleaning"))).toMatchObject([{ state: "cleaning", mine: true }]);
    expect(jobsNow([job], said("clean"))).toEqual([]);
  });
});
