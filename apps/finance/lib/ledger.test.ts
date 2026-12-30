import { describe, expect, it } from "vitest";
import { monthOf, monthsBetween } from "./ledger";

describe("months of a report", () => {
  it("lists the months of a period across a year end", () => {
    expect(monthsBetween("2025-11-15", "2026-02-01")).toEqual([
      "2025-11",
      "2025-12",
      "2026-01",
      "2026-02",
    ]);
    expect(monthOf("2026-10-31")).toBe("2026-10");
  });
});
