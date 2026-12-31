import { describe, expect, it } from "vitest";
import { budgetState, budgetView, lastDayOf } from "./budgets";

const years = [
  { start: "2027-01-01", name: "2027" },
  { start: "2026-01-01", name: "2026" },
  { start: "2025-01-01", name: "2025" },
];
const now = { today: "2026-12-30", firstMonth: 1, basis: "billed" as const };

describe("budgets", () => {
  it("start with this year up to this month, and show another year whole", () => {
    const first = budgetView({}, years, now);
    expect(first).toEqual({ year: "2026-01-01", show: "sofar", basis: "billed" });
    expect(lastDayOf(first, "2026-02-10")).toBe("2026-02-28");
    const last = budgetView({ year: "2025-01", basis: "paid" }, years, now);
    expect(last).toEqual({ year: "2025-01-01", show: "year", basis: "paid" });
    expect(lastDayOf(last, "2026-02-10")).toBe("2025-12-31");
    expect(budgetView({ year: "1900-01", show: "x" }, years, now)).toEqual(first);
  });
  it("say good or bad the right way round for income and costs", () => {
    const of = (type: "income" | "cost", planned: number, actual: number) =>
      budgetState({ type, planned, actual });
    expect(of("cost", 100, 130)).toEqual({ kind: "over", amount: 30 });
    expect(of("cost", 100, 70)).toEqual({ kind: "left", amount: 30 });
    expect(of("income", 100, 70)).toEqual({ kind: "short", amount: 30 });
    expect(of("income", 100, 130)).toEqual({ kind: "more", amount: 30 });
    expect(of("income", 0, 130)).toEqual({ kind: "noPlan", amount: 130 });
    expect(of("cost", 100, 100)).toEqual({ kind: "onPlan", amount: 0 });
  });
});
