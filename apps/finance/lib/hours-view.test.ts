import { describe, expect, it } from "vitest";
import { monthsBack, readHoursQuery, wholeMonth } from "./hours-view";

const PROJECT = "00000000-0000-4000-8000-000000000001";

describe("the list of hours", () => {
  it("knows the last day of a month", () => {
    expect(wholeMonth("2027-02").to).toBe("2027-02-28");
    expect(wholeMonth("2028-02").to).toBe("2028-02-29");
    expect(wholeMonth("2027-12").to).toBe("2027-12-31");
  });
  it("offers this month and eleven before it, and an older one that was asked for", () => {
    const list = monthsBack("2027-01-31", "2024-05");
    expect(list[0]).toBe("2027-01");
    expect(list[11]).toBe("2026-02");
    expect(list[12]).toBe("2024-05");
  });
  it("gives staff only their own list, whatever the address says", () => {
    const q = readHoursQuery({ show: "people", employee: PROJECT }, false, "2027-01-15");
    expect(q.tab).toBe("all");
    expect(q.filter.employee).toBeUndefined();
  });
  it("counts people for one month, and shows only what waits to whoever approves", () => {
    expect(readHoursQuery({ show: "people" }, true, "2027-01-15").month).toBe("2027-01");
    expect(
      readHoursQuery({ show: "waiting", state: "approved" }, true, "2027-01-15").filter.state,
    ).toBe("waiting");
    expect(readHoursQuery({ month: "2027-13", project: "x" }, true, "2027-01-15").filter).toEqual(
      {},
    );
  });
});
