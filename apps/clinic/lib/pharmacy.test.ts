import { describe, expect, it } from "vitest";
import {
  byNeed,
  counters,
  countText,
  type PharmacyLine,
  type Stock,
  stockState,
  suggestQuantity,
} from "./pharmacy";

const TODAY = "2026-12-24";
const stock = (over: Partial<Stock>): Stock => ({
  id: "1",
  name: "Paracetamol 500 mg",
  form: "Tablet",
  price_minor: 5,
  currency: "USD",
  low_at: 100,
  active: true,
  in_stock: 500,
  promised: 0,
  past_date: 0,
  first_expiry: "2027-12-01",
  used_30_days: 0,
  counted_at: null,
  ...over,
});

describe("stock", () => {
  it("says what to do first", () => {
    expect(stockState(stock({}), TODAY)).toBe("enough");
    expect(stockState(stock({ in_stock: 100 }), TODAY)).toBe("low");
    expect(stockState(stock({ in_stock: 50 }), TODAY)).toBe("out");
    // Promised medicines are not there to give.
    expect(stockState(stock({ in_stock: 150, promised: 60 }), TODAY)).toBe("low");
    expect(stockState(stock({ low_at: 0, in_stock: 0, first_expiry: null }), TODAY)).toBe("out");
    expect(stockState(stock({ first_expiry: "2027-02-22" }), TODAY)).toBe("soon");
    expect(stockState(stock({ first_expiry: "2027-02-23" }), TODAY)).toBe("enough");
    expect(stockState(stock({ past_date: 3 }), TODAY)).toBe("past");
  });

  it("puts those first that need somebody", () => {
    const list = [
      stock({ name: "A" }),
      stock({ name: "C", in_stock: 0 }),
      stock({ name: "B", in_stock: 90 }),
    ];
    expect(byNeed(list, TODAY).map((m) => m.name)).toEqual(["C", "B", "A"]);
  });

  it("counts in words", () => {
    expect(countText(1, "Tablet")).toBe("1 tablet");
    expect(countText(1200, "Tablet")).toBe("1,200 tablets");
    expect(countText(2, "Suppository")).toBe("2 suppositories");
    expect(countText(2, "Box")).toBe("2 boxes");
  });
});

describe("how many to give", () => {
  const line = (dose: string, how_often: string, days: number | null = 3) => ({
    dose,
    how_often,
    days,
  });
  it("counts tablets for the days", () => {
    expect(suggestQuantity(line("2 tablets", "Morning and evening"), "Tablet")).toBe(12);
    expect(suggestQuantity(line("1 capsule", "Every 8 hours", 7), "Capsule")).toBe(21);
    expect(suggestQuantity(line("1 tablet", "Once a day", 30), "Tablet")).toBe(30);
  });
  it("gives one bottle or tube", () => {
    expect(suggestQuantity(line("5 ml", "Three times a day"), "Bottle")).toBe(1);
  });
  it("leaves it to the pharmacist when it cannot tell", () => {
    expect(suggestQuantity(line("2 tablets", "Only when needed"), "Tablet")).toBeNull();
    expect(suggestQuantity(line("2 tablets", "Once a day", null), "Tablet")).toBeNull();
    expect(suggestQuantity(line("500 mg", "Once a day"), "Tablet")).toBeNull();
    expect(suggestQuantity(line("1.5 tablets", "Once a day"), "Tablet")).toBeNull();
    expect(suggestQuantity(line("Half a tablet", "Once a day"), "Tablet")).toBeNull();
    expect(suggestQuantity(line("2 tablets", "Every full moon"), "Tablet")).toBeNull();
    expect(suggestQuantity(line("2 tablets", "Once a day"), null)).toBeNull();
  });
});

it("serves who can be served first", () => {
  const line = (
    encounter_id: string,
    state: PharmacyLine["state"],
    written_at: string,
    stopped = false,
  ) => ({ encounter_id, state, written_at, stopped }) as PharmacyLine;
  const list = counters([
    line("pays", "to_pay", "2026-12-24T08:00:00Z"),
    line("late", "new", "2026-12-24T10:00:00Z"),
    line("early", "new", "2026-12-24T09:00:00Z"),
    line("paid", "ready", "2026-12-24T11:00:00Z"),
    line("paid", "to_pay", "2026-12-24T11:00:00Z"),
    line("stopped", "ready", "2026-12-24T07:00:00Z", true),
  ]);
  expect(list.map((c) => [c.encounter, c.state])).toEqual([
    ["paid", "ready"],
    ["early", "new"],
    ["late", "new"],
    ["stopped", "refund"],
    ["pays", "to_pay"],
  ]);
});
