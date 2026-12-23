import { describe, expect, it } from "vitest";
import { ROLES } from "./roles";
import { navFor } from "./shell";

describe("the staff menu", () => {
  it("has unique links, and at most four at the bottom of a phone", () => {
    for (const role of ROLES) {
      const nav = navFor([role]);
      const hrefs = nav.map((item) => item.href);
      expect(new Set(hrefs).size).toBe(hrefs.length);
      expect(nav.filter((item) => item.primary).length).toBeLessThanOrEqual(4);
    }
  });

  it("shows settings to the head pastor only", () => {
    for (const role of ROLES)
      expect(navFor([role]).some((i) => i.href === "/settings")).toBe(role === "admin");
  });
});
