import { DEMOS } from "@corex/core/demo";
import { DEMO_TOURS } from "@corex/core/demo-tours";
import { describe, expect, it } from "vitest";
import { FEATURE_IDS } from "./features";
import { ROLES } from "./roles";
import { navFor } from "./shell";

const ALL = new Set(FEATURE_IDS);

describe("clinic navigation", () => {
  it("has unique links and at most four bottom-bar items for every role", () => {
    for (const role of ROLES) {
      const nav = navFor([role], ALL);
      const hrefs = nav.map((i) => i.href);
      expect(new Set(hrefs).size).toBe(hrefs.length);
      expect(nav.filter((i) => i.primary).length).toBeLessThanOrEqual(4);
    }
  });

  it("shows money only to the Cashier and the Admin, settings only to the Admin", () => {
    for (const role of ["cashier", "admin"])
      expect(navFor([role], ALL).map((i) => i.href)).toEqual(
        expect.arrayContaining(["/billing", "/products", "/refunds"]),
      );
    expect(navFor(["cashier"], new Set()).map((i) => i.href)).not.toContain("/products");
    for (const role of ["nurse", "receptionist"])
      for (const href of ["/billing", "/products", "/refunds"])
        expect(navFor([role], ALL).map((i) => i.href)).not.toContain(href);
    expect(navFor(["clinician"], ALL).map((i) => i.href)).not.toContain("/billing");
    expect(navFor(["admin"], ALL).map((i) => i.href)).toContain("/settings");
    expect(navFor(["receptionist"], ALL).map((i) => i.href)).not.toContain("/settings");
  });
});

it("shows the Lab and the Pharmacist no patients, appointments or money", () => {
  expect(navFor(["lab"], ALL).map((i) => i.href)).toEqual(["/", "/lab", "/reports"]);
  expect(navFor(["lab"], new Set()).map((i) => i.href)).toEqual(["/"]);
  expect(navFor(["pharmacist"], ALL).map((i) => i.href)).toEqual(["/", "/pharmacy", "/reports"]);
  expect(navFor(["pharmacist"], new Set()).map((i) => i.href)).toEqual(["/"]);
});

describe("the demo's tour", () => {
  it.each(DEMOS.clinic.accounts.filter((a) => !a.guest))(
    "shows the $label only pages in their menu",
    (account) => {
      const stops = DEMO_TOURS.clinic[account.slug] ?? [];
      const menu = navFor([account.role], ALL).map((i) => i.href);
      expect(stops.length).toBeGreaterThanOrEqual(Math.min(3, menu.length));
      expect(stops.length).toBeLessThanOrEqual(6);
      for (const stop of stops) expect(menu).toContain(stop.href);
    },
  );
});
