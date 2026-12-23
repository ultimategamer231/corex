// The screens that differ in a church with branches, at every width.
import { expect, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";
import { type Person, signInAs, switcher } from "./helpers";

const screens: { person: Person; path: string; heading: string | RegExp }[] = [
  { person: "admin", path: "/", heading: "All branches" },
  { person: "treasurer", path: "/", heading: "All my branches" },
  { person: "admin", path: "/members", heading: "Members" },
  { person: "admin", path: "/members/moves", heading: "Moving to another branch" },
  { person: "admin", path: "/members/new", heading: "Add a member" },
  { person: "admin", path: "/attendance", heading: "Attendance" },
  { person: "admin", path: "/door", heading: /Prayer day|Sunday service/ },
  { person: "admin", path: "/departments", heading: "Departments" },
  { person: "admin", path: "/events", heading: "Events" },
  { person: "admin", path: "/messages", heading: "Messages" },
  { person: "admin", path: "/expenses", heading: "Expenses" },
  { person: "treasurer", path: "/giving", heading: "Giving" },
  { person: "admin", path: "/reports?report=branches", heading: "Reports" },
  { person: "admin", path: "/reports?report=branches&part=months", heading: "Reports" },
  { person: "admin", path: "/settings?tab=branches", heading: "Settings" },
  { person: "admin", path: "/settings?tab=users", heading: "Settings" },
];

for (const { person, path, heading } of screens) {
  test(`${person} ${path} is accessible and fits`, async ({ page }, testInfo) => {
    await signInAs(page, person);
    for (const width of widths) {
      await setWidth(page, width);
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
      await expect(switcher(page)).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await expectNoHorizontalOverflow(page);
      await expectTouchTargets(page);
      if (width === 390 || width === 1440)
        await saveScreenshot(
          page,
          testInfo,
          `branches-${person}${path.replace(/[/?=&]+/g, "-")}-${width}`,
        );
    }
  });
}
