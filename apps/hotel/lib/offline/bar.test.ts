import { describe, expect, it } from "vitest";
import { foodOn, ordersNow, signingNow, slipCode } from "./bar";
import type { BarPart, CopyStay, Work, WorkData } from "./types";

const bar: BarPart = {
  currency: "USD",
  rate: 190,
  menu: [{ id: "beer", part: "Beer", name: "Club beer", price_minor: 400, sold_out: false }],
  signing: [
    { stay: "s1", room: "101", last_name: "Weah" },
    { stay: "s2", room: "201", last_name: "Toe" },
  ],
  orders: [
    {
      id: "o1",
      number: "F-1001",
      place: "Table 2",
      opened_at: "2027-01-15T10:00:00Z",
      items: [{ id: "l1", item: "beer", name: "Club beer", price_minor: 400, count: 1 }],
    },
  ],
};
let n = 0;
const order = (data: Partial<WorkData["order"]>): Work => ({
  id: `w${++n}`,
  kind: "order",
  at: `2027-01-15T11:00:0${n}Z`,
  data: { order: "o1", place: "Table 2", items: [], pay: null, stay: null, ...data },
});
const beer = (id: string, count = 1, told = 400) => ({ id, item: "beer", count, told });
const pay = { id: "p", currency: "USD" as const, amount: 1200, rate: null };

describe("the restaurant without internet", () => {
  it("puts more on a bill, once, also when the copy has it already", () => {
    const [o] = ordersNow(bar, [
      order({ items: [beer("l1")] }),
      order({ items: [beer("l2", 2, 350)] }),
    ]);
    expect(o?.lines.map((l) => [l.id, l.count, l.price_minor])).toEqual([
      ["l1", 1, 400],
      ["l2", 2, 350],
    ]);
    expect(o?.end).toBeNull();
    expect(o?.number).toBe("F-1001");
  });

  it("does not change a bill that is finished", () => {
    const all = ordersNow(bar, [
      order({ order: "new", place: "Bar", items: [beer("a", 3)], pay }),
      order({ order: "new", items: [beer("b")], stay: "s1" }),
    ]);
    expect(all.map((o) => o.place)).toEqual(["Table 2", "Bar"]);
    expect(all[1]).toMatchObject({ number: null, end: { pay, stay: null } });
    expect(all[1]?.lines).toHaveLength(1);
  });

  it("knows what a guest put on the room", () => {
    const all = ordersNow(bar, [order({ items: [beer("l2", 2)], stay: "s2" })]);
    expect(all[0]?.end?.stay).toBe("s2");
    const lines = (company?: CopyStay["company"], left = Infinity) =>
      all.flatMap((o) => foodOn(o, "s2", company, left)).map((l) => [l.what, l.amount, l.company]);
    expect(lines()).toEqual([
      ["Club beer", 400, undefined],
      ["2 x Club beer", 800, undefined],
    ]);
    // A company pays up to a limit, and not every part of the menu (HOT-06).
    const firm = {
      name: "Rivercess Water",
      room: true,
      extras: [],
      food: true,
      food_a_day: 2000,
      food_left: 500,
      guest_parts: [],
    };
    expect(lines(firm, 500)).toEqual([
      ["Club beer", 400, true],
      ["2 x Club beer, a part", 100, true],
      ["2 x Club beer, the rest", 700, undefined],
    ]);
    expect(lines({ ...firm, guest_parts: ["Beer"] }, 500).every((l) => !l[2])).toBe(true);
    expect(lines(firm, -100).every((l) => !l[2])).toBe(true);
  });

  it("asks for no signature of a guest who has left since", () => {
    const stay = (id: string, status: string) => ({ id, status }) as CopyStay;
    expect(signingNow(bar)).toHaveLength(2);
    expect(signingNow(bar, [stay("s1", "out"), stay("s2", "in")]).map((r) => r.room)).toEqual([
      "201",
    ]);
  });

  it("gives the paper a short code from the bill itself", () => {
    expect(slipCode("0a1b2c3d-0000-4000-8000-000000000000")).toBe("0A1B2C");
  });
});
