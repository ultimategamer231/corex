import { describe, expect, it } from "vitest";
import { chartColumns, shares, showOf, showPeriod } from "./home";

describe("the days of a dashboard", () => {
  it("starts a week on Monday", () => {
    // 24 December 2026 is a Thursday, the 27th a Sunday.
    expect(showPeriod("week", "2026-12-24")).toEqual({ from: "2026-12-21", to: "2026-12-24" });
    expect(showPeriod("week", "2026-12-27").from).toBe("2026-12-21");
    expect(showPeriod("week", "2026-12-28").from).toBe("2026-12-28");
    expect(showPeriod("month", "2026-12-24")).toEqual({ from: "2026-12-01", to: "2026-12-24" });
    expect(showPeriod("today", "2026-12-24")).toEqual({ from: "2026-12-24", to: "2026-12-24" });
    expect(showOf("year")).toBe("today");
  });

  it("shows seven days, or eight weeks that touch", () => {
    const days = chartColumns("today", "2026-12-24");
    expect(days.map((d) => d.label)).toEqual([
      "Fri 18",
      "Sat 19",
      "Sun 20",
      "Mon 21",
      "Tue 22",
      "Wed 23",
      "Today",
    ]);
    const weeks = chartColumns("month", "2026-12-24");
    expect(weeks).toHaveLength(8);
    expect(weeks[0]).toEqual({ from: "2026-11-02", to: "2026-11-08", label: "2 Nov" });
    expect(weeks.at(-1)).toEqual({ from: "2026-12-21", to: "2026-12-24", label: "Now" });
  });
});

describe("what was billed", () => {
  it("compares one currency and never adds two together", () => {
    const { rows, currency } = shares([
      { kind: "discount", currency: "USD", amount_minor: -500 },
      { kind: "lab", currency: "USD", amount_minor: 5_000 },
      { kind: "consultation", currency: "LRD", amount_minor: 750_000 },
      { kind: "consultation", currency: "USD", amount_minor: 10_000 },
      { kind: "product", currency: "LRD", amount_minor: 600_000 },
    ]);
    expect(currency).toBe("USD");
    expect(rows.map((r) => [r.label, r.share])).toEqual([
      ["Consultations", 100],
      ["Lab tests", 50],
      ["Products", 0],
      ["Discounts", 0],
    ]);
    expect(rows[0]?.amounts.map((a) => a.currency)).toEqual(["USD", "LRD"]);
  });

  it("compares Liberian dollars when nothing was billed in US dollars", () => {
    const { rows, currency } = shares([{ kind: "lab", currency: "LRD", amount_minor: 900 }]);
    expect(currency).toBe("LRD");
    expect(rows[0]?.share).toBe(100);
    expect(shares([]).rows).toEqual([]);
  });
});
