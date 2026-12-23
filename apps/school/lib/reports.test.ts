import { describe, expect, it } from "vitest";
import { balanceCells, markCells, reportQuery, reportsFor } from "./reports";

describe("who may open which report", () => {
  it("follows the role table", () => {
    const all = ["students", "attendance", "grades", "balances", "received"];
    expect(reportsFor(["super_admin"])).toEqual(all);
    expect(reportsFor(["principal"])).toEqual(all);
    // The Registrar sees no money, the Finance Admin no grades.
    expect(reportsFor(["registrar"])).toEqual(["students", "attendance", "grades"]);
    expect(reportsFor(["bursar"])).toEqual(["students", "balances", "received"]);
    for (const role of ["teacher", "parent", "student"]) expect(reportsFor([role])).toEqual([]);
  });
});

describe("figures", () => {
  it("late counts as in school", () => {
    expect(
      markCells([
        { present: 8, late: 1, absent: 1, excused: 0 },
        { present: 10, late: 0, absent: 0, excused: 0 },
      ]),
    ).toEqual(["18", "1", "1", "0", "95.0%"]);
    expect(markCells([]).at(-1)).toBe("-");
  });

  it("keeps the currencies apart", () => {
    const b = (currency: string, paid_minor: number, balance_minor: number) => ({
      student_id: "s",
      currency,
      billed_minor: paid_minor + balance_minor,
      paid_minor,
      balance_minor,
    });
    expect(
      balanceCells([b("USD", 100, 50), b("USD", 1, 0), b("LRD", 7, 3)], ["USD", "LRD"]),
    ).toEqual([
      { minor: 101, currency: "USD" },
      { minor: 50, currency: "USD" },
      { minor: 7, currency: "LRD" },
      { minor: 3, currency: "LRD" },
    ]);
  });
});

describe("the export link", () => {
  it("carries only the filters the report uses", () => {
    const request = {
      classes: [],
      terms: [],
      period: { from: "2026-12-01", to: "2026-12-23" },
      section: { id: "c1", label: "ABC A", students: 1, teacherId: null },
    };
    expect(reportQuery({ ...request, kind: "received" }).toString()).toBe(
      "report=received&from=2026-12-01&to=2026-12-23",
    );
    expect(reportQuery({ ...request, kind: "students" }).toString()).toBe(
      "report=students&class=c1",
    );
  });
});
