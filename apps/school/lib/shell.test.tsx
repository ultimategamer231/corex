import { DEMOS } from "@corex/core/demo";
import { DEMO_TOURS } from "@corex/core/demo-tours";
import { describe, expect, it } from "vitest";
import { allNavHrefs, familyLayout, navFor } from "./shell";

describe("app navigation", () => {
  it("has unique, absolute links with labels", () => {
    expect(new Set(allNavHrefs).size).toBe(allNavHrefs.length);
    for (const item of navFor(["super_admin", "registrar", "bursar", "student"], "college")) {
      expect(item.href.startsWith("/")).toBe(true);
      expect(item.label.trim()).not.toBe("");
    }
  });

  it("shows each role only its own sections", () => {
    const labels = (roles: string[]) => navFor(roles, "college").map((i) => i.label);
    expect(labels(["student"])).toEqual([
      "Dashboard",
      "Course planning",
      "Grades",
      "Fees",
      "Announcements",
      "Reports",
    ]);
    expect(labels(["instructor"])).toEqual(["Dashboard", "Attendance", "Grades", "Announcements"]);
    expect(labels(["bursar"])).toEqual([
      "Dashboard",
      "Students",
      "Fees",
      "Announcements",
      "Reports",
    ]);
    expect(labels(["super_admin"])).toContain("Settings");
    expect(labels(["registrar"])).not.toContain("Settings");
    expect(labels(["registrar"])).not.toContain("Fees");
  });

  it("hides College-only sections in the High School edition and the reverse", () => {
    const labels = navFor(["registrar", "student"], "highschool").map((i) => i.label);
    expect(labels).not.toContain("Course planning");
    expect(labels).not.toContain("Registration");
    expect(labels).toContain("Promotions");
    expect(navFor(["registrar"], "college").map((i) => i.label)).not.toContain("Promotions");
  });

  it("gives parents their children's attendance, grades and fees", () => {
    const menu = navFor(["parent"], "highschool");
    expect(menu.map((i) => i.label)).toEqual([
      "Dashboard",
      "Calendar",
      "Attendance",
      "Grades",
      "Timetable",
      "Fees",
      "Announcements",
    ]);
    expect(menu.filter((i) => i.primary).map((i) => i.label)).toEqual([
      "Dashboard",
      "Attendance",
      "Grades",
      "Fees",
    ]);
  });

  it("uses the simple layout only for people who are nothing but family", () => {
    expect(familyLayout(["parent"], "highschool")).toBe(true);
    expect(familyLayout(["parent", "teacher"], "highschool")).toBe(false);
    expect(familyLayout(["student"], "college")).toBe(false);
  });

  it("shows the timetable to everyone but the Finance Admin, in High Schools only", () => {
    const has = (role: string, edition: "college" | "highschool") =>
      navFor([role], edition).some((i) => i.href === "/timetable");
    for (const role of ["super_admin", "principal", "registrar", "teacher", "student", "parent"])
      expect(has(role, "highschool"), role).toBe(true);
    expect(has("bursar", "highschool")).toBe(false);
    expect(has("registrar", "college")).toBe(false);
  });

  it("shows Payments to those who see money, in High Schools only", () => {
    const has = (role: string, edition: "college" | "highschool") =>
      navFor([role], edition).some((i) => i.href === "/payments");
    for (const role of ["super_admin", "principal", "bursar"])
      expect(has(role, "highschool"), role).toBe(true);
    for (const role of ["registrar", "teacher", "student", "parent"])
      expect(has(role, "highschool"), role).toBe(false);
    expect(has("bursar", "college")).toBe(false);
  });

  it("uses the High School's words and shows what waits", () => {
    const menu = navFor(["principal", "registrar"], "highschool", {
      "/grades": { count: 24, label: "grade sheets to approve" },
    });
    expect(menu.map((i) => i.label)).toContain("Classes");
    expect(menu.find((i) => i.href === "/grades")?.waiting?.count).toBe(24);
    expect(menu.find((i) => i.href === "/students")?.waiting).toBeUndefined();
    expect(navFor(["registrar"], "college").map((i) => i.label)).toContain("Academics");
  });

  it("puts at most four items in the mobile bottom bar", () => {
    expect(navFor(["super_admin"], "college").filter((i) => i.primary)).toHaveLength(4);
    expect(
      navFor(["principal"], "highschool")
        .filter((i) => i.primary)
        .map((i) => i.label),
    ).toEqual(["Dashboard", "Students", "Attendance", "Grades"]);
  });
});

describe.each(["college", "highschool"] as const)("the %s demo's tour", (name) => {
  it.each(DEMOS[name].accounts)("shows the $label only pages in their menu", (account) => {
    const stops = DEMO_TOURS[name][account.slug] ?? [];
    const menu = navFor([account.role], name).map((i) => i.href);
    expect(stops.length).toBeGreaterThanOrEqual(3);
    expect(stops.length).toBeLessThanOrEqual(6);
    for (const stop of stops) expect(menu).toContain(stop.href);
  });
});
