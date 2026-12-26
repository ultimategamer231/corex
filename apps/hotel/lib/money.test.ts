import { describe, expect, it } from "vitest";
import { balanceWords, countsFor, rateWords, typedMinor } from "./money";

describe("money on a bill", () => {
  it("counts the other currency at the rate, in both directions", () => {
    expect(countsFor(1140000, "LRD", "USD", 190)).toBe(6000);
    expect(countsFor(6000, "USD", "LRD", 190)).toBe(1140000);
    expect(countsFor(6000, "USD", "USD", null)).toBe(6000);
    expect(countsFor(6000, "LRD", "USD", null)).toBeNull();
    // Half a cent goes up, as in the database.
    expect(countsFor(95, "LRD", "USD", 190)).toBe(1);
  });

  it("reads what somebody types", () => {
    expect(typedMinor("11,400.00")).toBe(1140000);
    expect(typedMinor("11400")).toBe(1140000);
    expect(typedMinor("4.5")).toBe(450);
    for (const bad of ["", "-5", "4.555", "five"]) expect(typedMinor(bad)).toBeNull();
  });

  it("never shows a minus to the front desk", () => {
    expect(balanceWords(3950)).toEqual({ label: "Left to pay", amount: 3950 });
    expect(balanceWords(-1000)).toEqual({ label: "To give back", amount: 1000 });
    expect(rateWords(190)).toBe("L$190 for US$1");
    expect(rateWords(190.5)).toBe("L$190.50 for US$1");
  });
});
