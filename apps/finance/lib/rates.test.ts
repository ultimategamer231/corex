import { describe, expect, it } from "vitest";
import { isFar, rateArgs, rateDivides, rateFrom, rateQuestion, rateText } from "./rates";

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

  it("notices a rate that is far from the latest one", () => {
    const latest = rateFrom({ currency: "LRD", rate: 190, divides: true }, true) ?? 0;
    expect(latest).toBe(190);
    expect(rateFrom({ currency: "LRD", rate: 190, divides: true }, false)).toBe(0.00526316);
    expect(rateFrom(undefined, true)).toBeNull();
    for (const fine of ["190", "228", "160", "", "abc", "0"])
      expect(isFar(fine, latest), fine).toBe(false);
    // The wrong way round, a digit too many, a digit missing.
    for (const far of ["0.005263", "1,900", "19", "229", "158"])
      expect(isFar(far, latest), far).toBe(true);
  });
});
