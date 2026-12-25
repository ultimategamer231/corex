import { describe, expect, it } from "vitest";
import {
  type Night,
  partsOf,
  readReportRequest,
  reportQuery,
  reportsFor,
  roomBars,
  roomFigures,
} from "./reports";

const TODAY = "2027-01-15";
const all = new Set(["companies", "halls", "restaurant"] as const);
const none = new Set<never>();

describe("what is asked for", () => {
  it("starts with the rooms of this month", () => {
    expect(readReportRequest({}, all, TODAY)).toEqual({
      kind: "rooms",
      part: "types",
      period: { from: "2027-01-01", to: TODAY },
    });
  });
  it("leaves out what the hotel does not have", () => {
    expect(reportsFor(none)).not.toContain("companies");
    expect(partsOf("money", none).map(([p]) => p)).not.toContain("food");
    expect(readReportRequest({ report: "halls" }, none, TODAY).kind).toBe("rooms");
    expect(readReportRequest({ report: "money", part: "food" }, none, TODAY).part).toBe("days");
  });
  it("never looks further than a year, or into days that did not happen", () => {
    const { period } = readReportRequest({ from: "2020-01-01", to: "2030-01-01" }, all, TODAY);
    expect(period).toEqual({ from: "2026-01-15", to: TODAY });
    expect(readReportRequest({ from: "nonsense", to: "2027-13-45" }, all, TODAY).period).toEqual({
      from: "2027-01-01",
      to: TODAY,
    });
    // Events are known before their day.
    expect(readReportRequest({ report: "halls" }, all, TODAY).period.to).toBe("2027-01-31");
    expect(
      readReportRequest({ report: "halls", from: TODAY, to: "2027-03-01" }, all, TODAY).period.to,
    ).toBe("2027-03-01");
  });
  it("keeps dates out of the address of a report about now", () => {
    expect(reportQuery(readReportRequest({ report: "unpaid" }, all, TODAY))).toBe("report=unpaid");
  });
});

const night = (n: Partial<Night>): Night => ({
  night: TODAY,
  type_id: "a",
  sold: 0,
  could: 0,
  repair: 0,
  amount_minor: 0,
  ...n,
});

describe("the four figures", () => {
  it("counts empty rooms in the money per room, not in the average price", () => {
    const f = roomFigures([
      night({ sold: 3, could: 4, amount_minor: 15000 }),
      night({ sold: 1, could: 4, amount_minor: 7000 }),
    ]);
    expect(f).toMatchObject({ sold: 4, could: 8, taken: "50%", average: 5500, perRoom: 2750 });
  });
  it("says nothing when there was nothing to sell", () => {
    expect(roomFigures([])).toMatchObject({ taken: "-", average: null, perRoom: null });
  });
});

describe("the chart", () => {
  it("has a column for each night, and for each month when they are many", () => {
    const list = ["2027-01-14", "2027-01-15", "2027-02-01"].map((d) =>
      night({ night: d, sold: 1, could: 2 }),
    );
    expect(roomBars(list, { from: "2027-01-14", to: "2027-02-01" }).bars).toHaveLength(3);
    const months = roomBars(list, { from: "2027-01-01", to: "2027-02-28" });
    expect(months.bars.map((b) => [b.key, b.sold])).toEqual([
      ["2027-01", 2],
      ["2027-02", 1],
    ]);
    expect(months.most).toBe(4);
  });
});
