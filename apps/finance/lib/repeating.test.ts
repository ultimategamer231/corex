// @vitest-environment node
import { describe, expect, it } from "vitest";
import { nextMonth, repeatTotal, rhythm, typedLines } from "./repeating";

describe("what repeats (FIN-22)", () => {
  it("starts a month later, and at the end of a short month", () => {
    expect(nextMonth("2026-03-15")).toBe("2026-04-15");
    expect(nextMonth("2026-01-31")).toBe("2026-02-28");
    expect(nextMonth("2028-01-31")).toBe("2028-02-29");
    expect(nextMonth("2026-12-31")).toBe("2027-01-31");
  });

  it("says how often in words", () => {
    expect(rhythm("month", 1)).toBe("Every month");
    expect(rhythm("week", 2)).toBe("Every 2 weeks");
  });

  const kept = [
    {
      item: null,
      description: "Rent",
      quantity: "1.5000",
      price: 10_050,
      discount: "10",
      tax: "t",
    },
    {
      description: "Water",
      quantity: 1,
      price: 0,
      discount: 0,
      tax: "t",
      tax_amount: 250,
      claim: 50,
    },
  ];
  it("puts the kept lines back into the form as people of the country type them", () => {
    expect(typedLines(kept, "EUR", "DE")).toMatchObject([
      { description: "Rent", quantity: "1,5", price: "100,50", discount: "10", taxAmount: "" },
      { description: "Water", quantity: "1", taxAmount: "2,50", claim: "50" },
    ]);
  });

  it("counts the next one with the rate of its own day", () => {
    const tax = {
      id: "t",
      name: "GST",
      active: true,
      rates: [
        { percent: "10", from: "2026-07-01" },
        { percent: "7", from: "2020-01-01" },
      ],
    } as Parameters<typeof repeatTotal>[1][number];
    const total = (next_on: string) =>
      repeatTotal({ lines: kept.slice(0, 1), tax_included: false, next_on }, [tax], "invoice");
    // 1.5 x 100.50 less 10% is 135.68 (135.675 rounded up).
    expect(total("2026-06-30")).toBe(13_568 + 950);
    expect(total("2026-07-01")).toBe(13_568 + 1_357);
  });
});
