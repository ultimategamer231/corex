import { describe, expect, it } from "vitest";
import { menuParts, orderSchema, toAsk, totalOf } from "./orders";

const id = () => crypto.randomUUID();
const form = (more: Record<string, unknown> = {}) => ({
  id: id(),
  place: "Table 4",
  items: JSON.stringify([{ id: id(), item: id(), count: 2, told: 400 }]),
  how: "open",
  payment: id(),
  ...more,
});
const wrong = (more: Record<string, unknown>) => {
  const result = orderSchema.safeParse(form(more));
  return result.success ? [] : result.error.issues.map((i) => i.path[0]);
};

describe("a bill in the restaurant", () => {
  it("adds up, and keeps the order of the menu", () => {
    expect(totalOf([])).toBe(0);
    expect(
      totalOf([
        { price_minor: 1700, count: 2 },
        { price_minor: 400, count: 3 },
      ]),
    ).toBe(4600);
    const item = (part: string) => ({ id: "", part, name: "", price_minor: 0, sold_out: false });
    expect(menuParts([item("Mains"), item("Beer"), item("Mains")])).toEqual(["Mains", "Beer"]);
  });

  it("asks for Liberian dollars that exist, rounded up to a note of five", () => {
    expect(toAsk(1700, "USD", "USD", 190)).toBe(1700);
    expect(toAsk(1700, "USD", "LRD", 190)).toBe(323_000);
    expect(toAsk(333, "USD", "LRD", 190.5)).toBe(63_500);
    expect(toAsk(63_437, "LRD", "USD", 190.5)).toBe(333);
    expect(toAsk(1700, "USD", "LRD", null)).toBeNull();
  });

  it("says which field is missing", () => {
    expect(wrong({})).toEqual([]);
    expect(wrong({ place: " " })).toEqual(["place"]);
    expect(wrong({ how: "room" })).toEqual(["stay"]);
    expect(wrong({ how: "pay" })).toEqual(["amount"]);
    expect(wrong({ how: "pay", amount: "0" })).toEqual(["amount"]);
    expect(wrong({ how: "pay", amount: "5", method: "mobile_money" })).toEqual(["reference"]);
    expect(wrong({ items: "[" })).toEqual(["items"]);
    expect(
      wrong({ items: JSON.stringify([{ id: id(), item: id(), count: -1, told: 5 }]) }),
    ).toEqual(["items"]);
  });
});
