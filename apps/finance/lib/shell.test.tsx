import { DEMOS } from "@corex/core/demo";
import { DEMO_TOURS } from "@corex/core/demo-tours";
import { describe, expect, it } from "vitest";
import { navFor } from "./shell";

describe("finance navigation", () => {
  it("has unique, absolute links with labels for every role", () => {
    for (const role of ["owner", "accountant", "staff"]) {
      const nav = navFor([role]);
      const hrefs = nav.map((item) => item.href);
      expect(new Set(hrefs).size).toBe(hrefs.length);
      for (const item of nav) expect(item.href.startsWith("/")).toBe(true);
      expect(nav.filter((item) => item.primary).length).toBeLessThanOrEqual(4);
    }
  });

  it("keeps payroll, reports and settings from Staff (SPEC.md 9.1)", () => {
    const staff = navFor(["staff"]).map((i) => i.href);
    expect(staff).toEqual(["/", "/transactions", "/counterparties"]);
    expect(navFor(["accountant"]).map((i) => i.href)).toContain("/payroll");
  });
});

describe("the demo's tour", () => {
  it.each(DEMOS.finance.accounts)("shows the $label only pages in their menu", (account) => {
    const stops = DEMO_TOURS.finance[account.slug] ?? [];
    const menu = navFor([account.role]).map((i) => i.href);
    expect(stops.length).toBeGreaterThanOrEqual(3);
    expect(stops.length).toBeLessThanOrEqual(6);
    for (const stop of stops) expect(menu).toContain(stop.href);
  });
});
