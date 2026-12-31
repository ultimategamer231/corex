import { DEMOS } from "@corex/core/demo";
import { DEMO_TOURS } from "@corex/core/demo-tours";
import { describe, expect, it } from "vitest";
import { barFor, menuFor, navFor } from "./shell";
import { viewCookie, viewFor } from "./view";

const hrefs = (groups: ReturnType<typeof menuFor>) =>
  groups.flatMap((g) => g.pages.map((p) => p.href));

describe("the menu", () => {
  it("has each page once, with a name, for every role and view", () => {
    for (const role of ["owner", "admin", "accountant", "staff", "auditor"])
      for (const view of ["owner", "accountant", "staff"] as const) {
        const pages = menuFor(view, [role]).flatMap((g) => g.pages);
        expect(new Set(pages.map((p) => p.href)).size).toBe(pages.length);
        for (const page of pages) {
          expect(page.href).toMatch(/^\//);
          expect(page.label.length).toBeGreaterThan(2);
        }
      }
  });

  it("shows Staff only what they may open, whatever view is asked for (SPEC.md 9.1)", () => {
    for (const view of ["owner", "accountant", "staff"] as const)
      expect(hrefs(menuFor(view, ["staff"])).sort()).toEqual([
        "/",
        "/counterparties",
        "/transactions",
      ]);
    expect(navFor(["staff"]).map((p) => p.href)).not.toContain("/journal");
  });

  it("shows the invoices to Staff only when the Owner lets them sell (FIN-96)", () => {
    expect(hrefs(menuFor("staff", ["staff"], undefined, { sell: true }))).toContain("/invoices");
    expect(hrefs(menuFor("staff", ["staff"], undefined, { buy: true }))).not.toContain("/invoices");
  });

  it("shows the bills to Staff only when the Owner lets them write bills down (FIN-96)", () => {
    expect(hrefs(menuFor("staff", ["staff"], undefined, { buy: true }))).toContain("/bills");
    expect(hrefs(menuFor("staff", ["staff"], undefined, { sell: true }))).not.toContain("/bills");
  });

  it("shows Staff their hours only when they are an employee (FIN-104)", () => {
    expect(hrefs(menuFor("staff", ["staff"], undefined, { hours: true }))).toContain("/hours");
    expect(hrefs(menuFor("staff", ["staff"], undefined, { sell: true }))).not.toContain("/hours");
    expect(hrefs(menuFor("staff", ["staff"], undefined, { sell: true }))).not.toContain("/stock");
    expect(hrefs(menuFor("staff", ["staff"], undefined, { hours: true }))).not.toContain(
      "/projects",
    );
  });

  it("loses no page of the owner in the accountant's menu", () => {
    const accountant = hrefs(menuFor("accountant", ["accountant"]));
    for (const href of hrefs(menuFor("owner", ["owner"]))) expect(accountant).toContain(href);
    expect(accountant).toEqual(expect.arrayContaining(["/journal", "/chart"]));
  });

  it("has three pages in the bar of a phone, beside Add and More", () => {
    for (const role of ["owner", "accountant", "staff"])
      expect(barFor(menuFor(viewFor([role], undefined), [role]))).toHaveLength(3);
  });

  it("shows an outside accountant the books, and nothing that is only for changing (FIN-44)", () => {
    const pages = hrefs(menuFor(viewFor(["auditor"], "owner:owner"), ["auditor"]));
    expect(pages).toEqual(expect.arrayContaining(["/journal", "/reports", "/closing", "/history"]));
    expect(pages).not.toContain("/settings");
    // No "Add" for them, so the bar of a phone has one page more.
    expect(barFor(menuFor("accountant", ["auditor"]), true)).toHaveLength(4);
  });

  it("leaves out a part that is hidden or was not bought (FIN-46)", () => {
    for (const view of ["owner", "accountant"] as const) {
      expect(hrefs(menuFor(view, ["owner"]))).toContain("/payroll");
      expect(hrefs(menuFor(view, ["owner"], {}, { hidden: ["payroll"] }))).not.toContain(
        "/payroll",
      );
    }
    expect(navFor(["owner"], { hidden: ["payroll"] }).map((p) => p.href)).not.toContain("/payroll");
  });

  it("shows a sign only where something waits", () => {
    const pages = menuFor("owner", ["owner"], {
      invoices: { count: 2, label: "late", wrong: true },
      payroll: { count: 0, label: "to approve" },
    }).flatMap((g) => g.pages);
    expect(pages.filter((p) => p.waiting).map((p) => p.href)).toEqual(["/invoices"]);
  });
});

describe("the two views", () => {
  it("starts with the one of the role and remembers a choice for that role only", () => {
    expect(viewFor(["owner"], undefined)).toBe("owner");
    expect(viewFor(["accountant"], undefined)).toBe("accountant");
    expect(viewFor(["owner"], viewCookie(["owner"], "accountant"))).toBe("accountant");
    // The next person on this device starts with their own.
    expect(viewFor(["accountant"], viewCookie(["owner"], "owner"))).toBe("accountant");
    expect(viewFor(["owner"], "nonsense")).toBe("owner");
  });

  it("never gives Staff another view", () => {
    for (const cookie of [undefined, "owner:owner", "accountant:accountant", "staff:owner"])
      expect(viewFor(["staff"], cookie)).toBe("staff");
  });
});

describe("the demo's tour", () => {
  it.each(DEMOS.finance.accounts)("shows the $label only pages in their menu", (account) => {
    const stops = DEMO_TOURS.finance[account.slug] ?? [];
    // The staff member of the demo is one of the employees, and keeps the stock.
    const menu = navFor([account.role], { hours: true, stock: true }).map((i) => i.href);
    expect(stops.length).toBeGreaterThanOrEqual(3);
    expect(stops.length).toBeLessThanOrEqual(6);
    for (const stop of stops) expect(menu).toContain(stop.href);
  });
});
