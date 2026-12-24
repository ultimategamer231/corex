import { describe, expect, it } from "vitest";
import { readReportRequest, reportQuery, reportsFor, usesDates } from "./reports";
import type { Pledge } from "./spending";
import {
  amountsOf,
  notesFor,
  periodWords,
  type StatementLine,
  statements,
  statementTable,
} from "./statements";

const line = (more: Partial<StatementLine>): StatementLine => ({
  member_id: "a",
  name: "Grace Toe",
  sorted: "Toe Grace",
  number: "CCC-0214",
  type_id: "t",
  type: "Tithes",
  place: 1,
  currency: "USD",
  amount_minor: 24_000,
  ...more,
});
const period = { from: "2026-01-01", to: "2026-12-23" };

describe("giving statements (CHU-07, CHU-11)", () => {
  const list = statements([
    line({ type: "Offering", type_id: "o", place: 2, currency: "LRD", amount_minor: 1_440_000 }),
    line({}),
    line({ member_id: "b", name: "Moses Dennis", sorted: "Dennis Moses", number: "CCC-0002" }),
  ]);

  it("have one page for each member, by last name, with two currencies apart", () => {
    expect(list.map((s) => s.name)).toEqual(["Moses Dennis", "Grace Toe"]);
    expect(list[1]).toMatchObject({
      rows: [
        { type: "Tithes", sums: { LRD: 0, USD: 24_000 } },
        { type: "Offering", sums: { LRD: 1_440_000, USD: 0 } },
      ],
      total: { LRD: 1_440_000, USD: 24_000 },
    });
    expect(amountsOf({ LRD: 0, USD: 24_000 })).toEqual(["none", "US$240.00"]);
  });

  it("have the same numbers in Excel", () => {
    const table = statementTable(list, period);
    expect(table.rows).toHaveLength(3);
    expect(table.total).toEqual([
      "Total",
      "",
      "",
      { minor: 1_440_000, currency: "LRD" },
      { minor: 48_000, currency: "USD" },
    ]);
  });

  it("name the dates as people say them", () => {
    expect(periodWords(period)).toBe("1 January to 23 December 2026");
    expect(periodWords({ from: "2025-07-01", to: "2026-06-30" })).toBe(
      "1 July 2025 to 30 June 2026",
    );
    expect(periodWords({ from: "2026-01-05", to: "2026-01-05" })).toBe("5 January 2026");
  });

  it("say what is left of a promise only when they run up to today", () => {
    const pledge = {
      campaign: "Building fund",
      finished: false,
      currency: "USD",
      promised: 30_000,
      paid: 22_500,
      left_minor: 7_500,
    } as Pledge;
    expect(notesFor([pledge], period, "2026-12-23")).toEqual([
      "Building fund pledge: US$300.00 promised, US$225.00 paid, US$75.00 left.",
      "Payments still being checked are not included.",
    ]);
    expect(notesFor([pledge], { from: "2025-01-01", to: "2025-12-31" }, "2026-12-23")).toHaveLength(
      1,
    );
    expect(notesFor([{ ...pledge, finished: true }], period, "2026-12-23")).toHaveLength(1);
  });
});

describe("who may open which report", () => {
  const today = "2026-12-23";
  const secretary = { givers: false, totals: false, office: true, several: false };
  const treasurer = { givers: true, totals: true, office: false, several: false };
  const pastor = { givers: false, totals: true, office: true, several: false };

  it("keeps money from the office and people from the treasurer (CHU-14)", () => {
    expect(reportsFor(secretary)).toEqual(["attendance", "membership", "souls"]);
    expect(reportsFor(treasurer)).toEqual(["statements", "giving", "money"]);
    expect(reportsFor(pastor)).not.toContain("statements");
    // A church with one branch never sees the word (CHU-19).
    expect(reportsFor(pastor)).not.toContain("branches");
    expect(reportsFor({ ...pastor, several: true })).toContain("branches");
    // Somebody who types the address gets a report of their own.
    expect(readReportRequest({ report: "money" }, secretary, today)?.kind).toBe("attendance");
    expect(readReportRequest({ report: "statements" }, pastor, today)?.kind).toBe("giving");
    expect(
      readReportRequest({}, { givers: false, totals: false, office: false, several: false }, today),
    ).toBeNull();
  });

  it("starts with this year and never reads more than ten years", () => {
    expect(readReportRequest({}, treasurer, today)?.period).toEqual({
      from: "2026-01-01",
      to: today,
    });
    const long = readReportRequest({ from: "0001-01-01", to: "9999-12-31" }, treasurer, today);
    expect(long?.period.to).toBe(today);
    expect((long?.period.from ?? "") > "2016-01-01").toBe(true);
  });

  it("keeps the part and the dates in the address", () => {
    const request = readReportRequest(
      { report: "membership", part: "new", from: "2026-02-01", to: "2026-03-01" },
      pastor,
      today,
    );
    expect(request && reportQuery(request)).toBe(
      "report=membership&part=new&from=2026-02-01&to=2026-03-01",
    );
    expect(usesDates({ kind: "membership", part: "away" })).toBe(false);
    expect(readReportRequest({ report: "attendance", part: "x" }, pastor, today)?.part).toBe(
      "services",
    );
  });
});
