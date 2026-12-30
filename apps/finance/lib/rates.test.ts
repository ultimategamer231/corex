import { describe, expect, it } from "vitest";
import { rateArgs, rateDivides, rateQuestion, rateText } from "./rates";

describe("asking for a rate", () => {
  it("asks the way people say it, whichever currency is the main one", () => {
    expect(rateQuestion("USD", "LRD")).toEqual({ label: "How many LRD for 1 USD?", divides: true });
    expect(rateQuestion("LRD", "USD")).toEqual({
      label: "How many LRD for 1 USD?",
      divides: false,
    });
    expect(rateQuestion("USD", "EUR")).toEqual({
      label: "How many USD for 1 EUR?",
      divides: false,
    });
    expect(rateQuestion("LRD", "XOF").divides).toBe(false);
  });

  it("passes the rate and its direction, or nothing", () => {
    const read = (rate?: string, divides?: string) =>
      rateArgs({ fx_rate: rateText.parse(rate), fx_divides: rateDivides.parse(divides) });
    expect(read("190.25", "true")).toEqual({ p_rate: 190.25, p_rate_divides: true });
    expect(read("0.005263")).toEqual({ p_rate: 0.005263, p_rate_divides: false });
    expect(read(" ", "true")).toEqual({});
    expect(read()).toEqual({});
  });

  it("refuses what is not a rate", () => {
    for (const bad of ["0", "-1", "abc", "1.2.3", "1e5"])
      expect(rateText.safeParse(bad).success, bad).toBe(false);
  });
});
