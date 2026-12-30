import { describe, expect, it } from "vitest";
import { dueState, openOfDue, type Rule, rateText, versionOn, yearStartOf } from "./pay-rules";
import { showFor } from "./show";

const versions = [{ valid_from: "2026-07-01" }, { valid_from: "2026-01-01" }];
const rule = { versions } as unknown as Rule;

describe("taxes of salaries", () => {
  it("uses the rate of the month", () => {
    expect(versionOn(rule, "2026-06-01")?.valid_from).toBe("2026-01-01");
    expect(versionOn(rule, "2026-07-01")?.valid_from).toBe("2026-07-01");
    // Shown on the pages before it begins; the database counts nothing then.
    expect(versionOn(rule, "2025-12-01")?.valid_from).toBe("2026-01-01");
  });

  it("knows the tax year, also when it starts in the middle of a year", () => {
    expect(yearStartOf("2026-12-30", 1)).toBe("2026-01-01");
    expect(yearStartOf("2026-06-30", 7)).toBe("2025-07-01");
    expect(yearStartOf("2026-07-01", 7)).toBe("2026-07-01");
  });

  it("says the rate the way people do", () => {
    const show = showFor("LR");
    const rate = { rate: 190.5, day: "2026-12-20", source: "hand" } as const;
    expect(rateText("LRD", "USD", { ...rate, divides: true }, show)).toContain("1 USD = 190.5 LRD");
    expect(rateText("EUR", "USD", { ...rate, rate: 1.1, divides: false }, show)).toContain(
      "1 EUR = 1.1 USD",
    );
  });
});

describe("what is owed", () => {
  const due = (paid: number, due_on: string | null, amount = 100) => ({
    amount_minor: amount,
    paid_minor: paid,
    due_on,
  });
  const today = "2026-12-30";

  it("is late only after its day, and never without one", () => {
    const text = (d: ReturnType<typeof due>) => dueState(d, today).text;
    expect(text(due(0, "2026-12-29"))).toBe("Late");
    expect(text(due(0, "2026-12-30"))).toBe("Due soon");
    expect(text(due(0, "2027-01-07"))).toBe("Open");
    expect(text(due(0, null))).toBe("Open");
    expect(text(due(40, null))).toBe("Partly paid");
    expect(text(due(100, "2026-12-01"))).toBe("Paid");
  });

  it("can be below zero when more tax went back than was kept", () => {
    expect(openOfDue(due(0, null, -50))).toBe(-50);
    expect(dueState(due(0, "2026-12-01", -50), today).text).toBe("To take off");
  });
});
