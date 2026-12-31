import { describe, expect, it } from "vitest";
import { keptPart } from "./kept-part";

describe("tax kept back from a supplier", () => {
  const bill = { total: 113_000, tax: 13_000 };
  it("is counted on the amount without sales tax, or on all of it", () => {
    expect(keptPart({ percent: 10, counts_on: "net" }, bill, 113_000)).toEqual({
      on: 100_000,
      tax: 10_000,
    });
    expect(keptPart({ percent: 10, counts_on: "all" }, bill, 113_000)).toEqual({
      on: 113_000,
      tax: 11_300,
    });
  });
  it("is counted on the part that is paid, and rounds half up", () => {
    expect(keptPart({ percent: 10, counts_on: "net" }, bill, 56_500)).toEqual({
      on: 50_000,
      tax: 5_000,
    });
    expect(keptPart({ percent: 2.5, counts_on: "all" }, bill, 20)).toEqual({ on: 20, tax: 1 });
    expect(keptPart({ percent: 0.1, counts_on: "all" }, bill, 20)).toEqual({ on: 20, tax: 0 });
  });
});
