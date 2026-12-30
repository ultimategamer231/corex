import { POINT } from "@corex/core/money-any";
import { describe, expect, it } from "vitest";
import { numberStyle, roughly, showFor } from "./show";

describe("amounts and days the way of the country (FIN-93)", () => {
  it("writes numbers as people there do", () => {
    expect(showFor("LR").money(125_050, "USD")).toBe("US$1,250.50");
    expect(showFor("DE").money(125_050_00, "EUR")).toBe("€125.050,00");
    expect(showFor("CI").amount(1_250_500, "XOF").replace(/\s/g, " ")).toBe("1 250 500");
    expect(showFor("KE").count(1204)).toBe("1,204");
    // Latin digits also where the country has its own.
    expect(numberStyle("EG")).toEqual({ thousands: ",", decimal: "." });
  });

  it("never moves a day", () => {
    const before = process.env.TZ;
    process.env.TZ = "America/Los_Angeles";
    try {
      expect(showFor("LR").day("2026-10-04")).toBe("4 Oct 2026");
      expect(showFor("LR").longDay("2026-12-08").replace(",", "")).toBe("Tuesday 8 December 2026");
      expect(showFor("US").day("2026-10-04")).toBe("Oct 4, 2026");
      expect(showFor("LR").month("2026-10-01")).toBe("October 2026");
    } finally {
      process.env.TZ = before;
    }
  });

  it("keeps the figures on a chart short", () => {
    expect(roughly(214_586_42, 2, POINT)).toBe("215k");
    expect(roughly(12_450_00, 2, POINT)).toBe("12.5k");
    expect(roughly(2_000_00, 2, POINT)).toBe("2k");
    expect(roughly(3_450_000_00, 2, numberStyle("DE"))).toBe("3,5m");
    expect(roughly(-90_00, 2, POINT)).toBe("-90");
    expect(roughly(0, 0, POINT)).toBe("0");
  });
});
