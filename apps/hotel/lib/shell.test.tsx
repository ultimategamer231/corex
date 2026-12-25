import { DEMOS } from "@corex/core/demo";
import { DEMO_TOURS } from "@corex/core/demo-tours";
import { describe, expect, it } from "vitest";
import { FEATURE_IDS, featureStates } from "./features";
import { ROLES } from "./roles";
import { navFor } from "./shell";

const ALL = new Set(FEATURE_IDS);

describe("the staff menu", () => {
  it("has unique links, and at most four at the bottom of a phone", () => {
    for (const role of ROLES) {
      const nav = navFor([role], ALL);
      const hrefs = nav.map((item) => item.href);
      expect(new Set(hrefs).size).toBe(hrefs.length);
      expect(nav.filter((item) => item.primary).length).toBeLessThanOrEqual(4);
    }
  });

  it("shows each group once", () => {
    for (const role of ROLES) {
      const groups = navFor([role], ALL).map((i) => i.group ?? "");
      const headings = groups.filter((g, i) => g && g !== groups[i - 1]);
      expect(new Set(headings).size).toBe(headings.length);
    }
  });

  it("shows settings to the Owner only, and no prices to the house and the restaurant", () => {
    for (const role of ROLES) {
      const hrefs = navFor([role], ALL).map((i) => i.href);
      expect(hrefs.includes("/settings")).toBe(role === "admin");
      expect(hrefs.includes("/prices")).toBe(role === "admin" || role === "manager");
    }
  });
});

describe("features", () => {
  it("wait for the feature they need", () => {
    const row = (id: string, enabled: boolean, needs: string | null = null) => ({
      id,
      bought: true,
      enabled,
      needs,
    });
    const states = featureStates([
      row("online_booking", false),
      row("booking_deposit", true, "online_booking"),
      { ...row("sms", true), bought: false },
      row("halls", true),
    ]);
    expect(states).toMatchObject({
      online_booking: "off",
      booking_deposit: "blocked",
      sms: "ask",
      halls: "on",
      repairs: "ask",
    });
  });
});

describe("the demo's tour", () => {
  it.each(DEMOS.hotel.accounts.filter((a) => !a.guest))(
    "shows the $label only pages in their menu",
    (account) => {
      const stops = DEMO_TOURS.hotel[account.slug] ?? [];
      const menu = navFor([account.role], new Set(FEATURE_IDS)).map((i) => i.href);
      expect(stops.length).toBeGreaterThanOrEqual(3);
      expect(stops.length).toBeLessThanOrEqual(6);
      for (const stop of stops) expect(menu).toContain(stop.href);
    },
  );
});
