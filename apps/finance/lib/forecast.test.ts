import { describe, expect, it } from "vitest";
import { everyDay, itemHref, itemName } from "./forecast";
import { showFor } from "./show";

const show = showFor("LR");
const due = "2027-01-31";

describe("the forecast", () => {
  it("has every day, and money stays as it is on a day without anything", () => {
    const days = everyDay({
      today: "2026-12-30",
      to: "2027-01-02",
      start: 500,
      days: [{ day: "2026-12-31", in: 0, out: 200, after: 300 }],
    });
    expect(days.map((d) => [d.day, d.after])).toEqual([
      ["2026-12-30", 500],
      ["2026-12-31", 300],
      ["2027-01-01", 300],
      ["2027-01-02", 300],
    ]);
  });
  it("says what each amount is", () => {
    const of = (kind: string, name: string | null) => itemName({ kind, name, due }, show);
    expect(of("salaries", null)).toBe("Salaries of January 2027");
    expect(of("salaries_next", null)).toBe("Salaries of January 2027 (estimate)");
    expect(of("payroll_due", "Income tax, 2026-12")).toBe("Income tax, December 2026");
    expect(of("tax", "2026-10 - 2026-12")).toBe("Sales tax, October 2026 to December 2026");
    expect(of("tax_next", "2027-01 - 2027-01")).toBe("Sales tax, January 2027 (estimate)");
    expect(of("invoice", "INV-7, Shop, 2026-12")).toBe("INV-7, Shop, 2026-12");
  });
  it("opens the page behind it, when there is one", () => {
    expect(itemHref({ kind: "invoice", source_id: "a" })).toBe("/invoices/a");
    expect(itemHref({ kind: "kept_tax", source_id: null })).toBe("/taxes/kept");
    expect(itemHref({ kind: "expected_in", source_id: "a" })).toBeNull();
    expect(itemHref({ kind: "salaries_next", source_id: null })).toBeNull();
  });
});
