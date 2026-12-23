import { DEMOS } from "@corex/core/demo";
import { DEMO_TOURS } from "@corex/core/demo-tours";
import { describe, expect, it } from "vitest";
import { navFor } from "./shell";

describe("clinic navigation", () => {
  it("has unique links and at most four bottom-bar items for every role", () => {
    for (const role of ["admin", "clinician", "nurse", "receptionist", "cashier"]) {
      const nav = navFor([role]);
      const hrefs = nav.map((i) => i.href);
      expect(new Set(hrefs).size).toBe(hrefs.length);
      expect(nav.filter((i) => i.primary).length).toBeLessThanOrEqual(4);
    }
  });

  it("shows billing only to the Cashier and settings only to the Admin (SPEC.md 8.1)", () => {
    expect(navFor(["cashier"]).map((i) => i.href)).toContain("/billing");
    expect(navFor(["clinician"]).map((i) => i.href)).not.toContain("/billing");
    expect(navFor(["admin"]).map((i) => i.href)).toContain("/settings");
    expect(navFor(["receptionist"]).map((i) => i.href)).not.toContain("/settings");
  });
});

describe("the demo's tour", () => {
  it.each(DEMOS.clinic.accounts)("shows the $label only pages in their menu", (account) => {
    const stops = DEMO_TOURS.clinic[account.slug] ?? [];
    const menu = navFor([account.role]).map((i) => i.href);
    expect(stops.length).toBeGreaterThanOrEqual(3);
    expect(stops.length).toBeLessThanOrEqual(6);
    for (const stop of stops) expect(menu).toContain(stop.href);
  });
});
