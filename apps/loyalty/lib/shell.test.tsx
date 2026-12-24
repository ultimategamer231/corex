import { DEMOS } from "@corex/core/demo";
import { DEMO_TOURS } from "@corex/core/demo-tours";
import { describe, expect, it } from "vitest";
import { navFor } from "./shell";

describe("the staff menu", () => {
  it("has unique links, and at most four at the bottom of a phone", () => {
    for (const role of ["owner", "manager", "waiter"]) {
      const nav = navFor([role]);
      const hrefs = nav.map((item) => item.href);
      expect(new Set(hrefs).size).toBe(hrefs.length);
      expect(nav.filter((item) => item.primary).length).toBeLessThanOrEqual(4);
    }
  });

  it("gives waiters only the counter and the menu", () => {
    expect(navFor(["waiter"]).map((i) => i.href)).toEqual(["/stamp", "/redeem", "/today", "/menu"]);
  });

  it("has every stop of the demo tours", () => {
    for (const role of ["owner", "waiter"]) {
      const hrefs = navFor([role]).map((i) => i.href);
      for (const stop of DEMO_TOURS.loyalty[role] ?? []) expect(hrefs).toContain(stop.href);
    }
    expect(Object.keys(DEMO_TOURS.loyalty)).toEqual(DEMOS.loyalty.accounts.map((a) => a.slug));
  });

  it("calls the menu what this business calls it", () => {
    expect(navFor(["waiter"], "Prices").map((i) => i.label)).toContain("Prices");
  });

  it("shows settings to the owner only", () => {
    expect(navFor(["owner"]).map((i) => i.href)).toContain("/settings");
    expect(navFor(["manager"]).map((i) => i.href)).not.toContain("/settings");
  });
});
