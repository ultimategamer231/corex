import { DEMOS } from "@corex/core/demo";
import { DEMO_TOURS } from "@corex/core/demo-tours";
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

  it("shows each group once", () => {
    for (const role of ROLES) {
      const groups = navFor([role]).map((i) => i.group ?? "");
      const headings = groups.filter((g, i) => g && g !== groups[i - 1]);
      expect(new Set(headings).size).toBe(headings.length);
    }
  });

  it("gives an usher the door and nothing else", () => {
    expect(navFor(["usher"]).map((i) => i.href)).toEqual(["/door", "/door/guests", "/door/today"]);
    expect(navFor(["treasurer"]).some((i) => i.href.startsWith("/door"))).toBe(false);
  });

  it("has every stop of the demo tours", () => {
    for (const { slug, role, guest } of DEMOS.church.accounts) {
      if (guest) continue;
      const hrefs = navFor([role]).map((i) => i.href);
      for (const stop of DEMO_TOURS.church[slug] ?? []) expect(hrefs).toContain(stop.href);
    }
    expect(Object.keys(DEMO_TOURS.church)).toEqual(DEMOS.church.accounts.map((a) => a.slug));
  });

  it("shows settings to the head pastor only", () => {
    for (const role of ROLES)
      expect(navFor([role]).some((i) => i.href === "/settings")).toBe(role === "admin");
  });
});
