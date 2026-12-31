// The days behind "last quarter" and "compare with a year ago" (FIN-31), on every day of the
// year, for business years that start in any month.
import { describe, expect, it } from "vitest";
import { choicesOf, readRequest } from "../report-request";
import { comparedDay, comparedWith, dayBefore, namedPeriod, realDay, yearStart } from "./period";

const business = { year_first_month: 1, report_basis: "billed" as const };
const days = (from: string, to: string) => {
  const list: string[] = [];
  for (let at = Date.parse(from); at <= Date.parse(to); at += 86_400_000)
    list.push(new Date(at).toISOString().slice(0, 10));
  return list;
};

describe("the periods of a report", () => {
  it("start and end where people expect it", () => {
    const on = (name: Parameters<typeof namedPeriod>[0], today = "2026-12-30", first = 1) =>
      Object.values(namedPeriod(name, today, first)).join(" ");
    expect(on("this-month")).toBe("2026-12-01 2026-12-30");
    expect(on("last-month")).toBe("2026-11-01 2026-11-30");
    expect(on("last-month", "2027-01-31")).toBe("2026-12-01 2026-12-31");
    expect(on("this-quarter")).toBe("2026-10-01 2026-12-30");
    expect(on("last-quarter")).toBe("2026-07-01 2026-09-30");
    expect(on("this-year")).toBe("2026-01-01 2026-12-30");
    expect(on("last-year")).toBe("2025-01-01 2025-12-31");
    expect(on("twelve-months")).toBe("2026-01-01 2026-12-30");
    // A business year from July.
    expect(on("this-year", "2026-06-30", 7)).toBe("2025-07-01 2026-06-30");
    expect(on("last-year", "2026-07-01", 7)).toBe("2025-07-01 2026-06-30");
    // Quarters follow the business year: from February they are Feb, May, Aug and Nov.
    expect(on("this-quarter", "2026-01-15", 2)).toBe("2025-11-01 2026-01-15");
  });

  it("never have a gap and never overlap, on any day and for any business year", () => {
    for (let first = 1; first <= 12; first++)
      for (const today of days("2027-12-01", "2028-03-31")) {
        for (const unit of ["month", "quarter", "year"] as const) {
          const now = namedPeriod(`this-${unit}`, today, first);
          const last = namedPeriod(`last-${unit}`, today, first);
          expect(now.to).toBe(today);
          expect(now.from <= today).toBe(true);
          expect(last.to).toBe(dayBefore(now.from));
          expect(last.from <= last.to).toBe(true);
        }
        expect(namedPeriod("this-year", today, first).from).toBe(yearStart(today, first));
      }
  });

  it("are compared with the same days, also at the end of a month and in a leap year", () => {
    const with_ = (from: string, to: string, how: "before" | "year") =>
      Object.values(comparedWith({ from, to }, how)).join(" ");
    expect(with_("2026-12-01", "2026-12-30", "before")).toBe("2026-11-01 2026-11-30");
    expect(with_("2026-03-01", "2026-03-31", "before")).toBe("2026-02-01 2026-02-28");
    expect(with_("2026-02-01", "2026-02-28", "before")).toBe("2026-01-01 2026-01-31");
    expect(with_("2026-10-01", "2026-12-31", "before")).toBe("2026-07-01 2026-09-30");
    expect(with_("2026-03-10", "2026-03-16", "before")).toBe("2026-03-03 2026-03-09");
    expect(with_("2028-02-01", "2028-02-29", "year")).toBe("2027-02-01 2027-02-28");
    expect(with_("2027-02-01", "2027-02-28", "year")).toBe("2026-02-01 2026-02-28");
    expect(comparedDay("2026-12-30", "before")).toBe("2026-11-30");
    expect(comparedDay("2026-12-31", "year")).toBe("2025-12-31");
  });

  it("only take real days", () => {
    expect(realDay("2026-02-29")).toBeUndefined();
    expect(realDay("2028-02-29")).toBe("2028-02-29");
    for (const wrong of ["", "2026-13-01", "26-01-01", "0001-01-01", "2026-01-01'"])
      expect(realDay(wrong)).toBeUndefined();
  });
});

describe("what a report was asked for", () => {
  it("is made sensible when the address is wrong", () => {
    const request = readRequest(
      "profit",
      { period: "nonsense", basis: "x", compare: "y", account: "1 or 1=1" },
      "2026-12-30",
      business,
    );
    expect(request).toMatchObject({
      period: { from: "2026-12-01", to: "2026-12-30" },
      basis: "billed",
      compare: null,
    });
    expect(request.account).toBeUndefined();
    // Typed the wrong way round.
    expect(
      readRequest(
        "ledger",
        { period: "own", from: "2026-05-01", to: "2026-04-01" },
        "2026-12-30",
        business,
      ).period,
    ).toEqual({ from: "2026-04-01", to: "2026-05-01" });
  });

  it("follows the setting of the business until somebody chooses", () => {
    const paid = { ...business, report_basis: "paid" as const };
    expect(readRequest("profit", {}, "2026-12-30", paid).basis).toBe("paid");
    expect(readRequest("profit", { basis: "billed" }, "2026-12-30", paid).basis).toBe("billed");
  });

  it("is about one project, or what has none, and compares only then (FIN-53)", () => {
    const place = "11111111-1111-4111-8111-111111111111";
    const ask = (params: Parameters<typeof readRequest>[1]) =>
      readRequest("projects", { compare: "year", ...params }, "2026-12-30", business);
    expect(ask({ place })).toMatchObject({ place, compare: "year" });
    expect(ask({ place: "none" }).place).toBe("none");
    expect(ask({ place: "1 or 1=1" })).toMatchObject({ place: undefined, compare: null });
    expect(choicesOf(ask({ place })).place).toBe(place);
    // Other reports have no such choice.
    expect(readRequest("profit", { place }, "2026-12-30", business).place).toBeUndefined();
  });

  it("is the same after it went through an address", () => {
    for (const params of [
      { period: "last-quarter", compare: "year", basis: "paid" },
      { period: "own", from: "2026-01-05", to: "2026-02-07" },
      {},
    ]) {
      const request = readRequest("profit", params, "2026-12-30", business);
      expect(readRequest("profit", choicesOf(request), "2026-12-30", business)).toEqual(request);
    }
  });
});
