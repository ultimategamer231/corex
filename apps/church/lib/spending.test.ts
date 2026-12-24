import { describe, expect, it } from "vitest";
import {
  type CampaignRow,
  campaigns,
  campaignTime,
  expenseState,
  monthDays,
  monthFrom,
  moveMonth,
  percent,
} from "./spending";

const row = (over: Partial<CampaignRow>): CampaignRow => ({
  id: "a",
  branch_id: "b",
  name: "Building fund 2026",
  type_id: "t",
  type: "Building fund",
  starts_on: "2026-01-01",
  ends_on: null,
  finished_on: null,
  people: 2,
  currency: "USD",
  promised: 100,
  paid: 40,
  left_minor: 60,
  ...over,
});

describe("campaigns", () => {
  it("keeps the two currencies of one campaign apart (CHU-07)", () => {
    const [c, empty] = campaigns([
      row({}),
      row({ currency: "LRD", promised: 5, paid: 5, left_minor: 0 }),
      row({ id: "c", currency: null, promised: 0, paid: 0, left_minor: 0, people: 0 }),
    ]);
    expect(c?.totals).toEqual([
      { currency: "USD", promised: 100, paid: 40, left: 60 },
      { currency: "LRD", promised: 5, paid: 5, left: 0 },
    ]);
    expect(empty?.totals).toEqual([]);
  });

  it("says 100% only when nothing is left", () => {
    expect(percent(100_000, 1)).toBe(99);
    expect(percent(100_000, 0)).toBe(100);
    expect(percent(300, 300)).toBe(0);
  });

  it("says until when, or that it is finished", () => {
    expect(campaignTime({ ends_on: "2027-01-31", finished_on: null })).toBe("until 31 Jan 2027");
    expect(campaignTime({ ends_on: "2027-01-31", finished_on: "2026-12-03" })).toBe(
      "finished 3 Dec 2026",
    );
    expect(campaignTime({ ends_on: null, finished_on: null })).toBeNull();
  });
});

describe("expenses", () => {
  it("wait for a pastor who did not ask", () => {
    const pastor = { approver: true, treasurer: false };
    expect(expenseState({ status: "waiting", mine: false }, pastor).label).toBe("Waiting for you");
    expect(expenseState({ status: "waiting", mine: true }, pastor).label).toBe(
      "Waiting for approval",
    );
  });

  it("are listed by month, never a later one", () => {
    const today = "2026-12-23";
    expect(monthFrom("2026-11", today)).toBe("2026-11");
    for (const wrong of ["2027-01", "2026-13", "x", undefined])
      expect(monthFrom(wrong, today)).toBe("2026-12");
    expect(monthDays("2028-02")).toEqual({ from: "2028-02-01", until: "2028-02-29" });
    expect(moveMonth("2026-01", -1)).toBe("2025-12");
    expect(moveMonth("2026-12", 1)).toBe("2027-01");
  });
});
