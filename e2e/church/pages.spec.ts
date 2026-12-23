// Every Church screen: accessibility, layout and touch targets at every width.
import { expect, type Page, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";
import { open, type Role, signInAs } from "./helpers";

async function check(page: Page) {
  await expectNoSeriousA11yViolations(page);
  await expectNoHorizontalOverflow(page);
  await expectTouchTargets(page);
}

const screens: { role: Role; path: string; heading: string | RegExp }[] = [
  { role: "admin", path: "/", heading: /^Welcome/ },
  { role: "usher", path: "/", heading: /^Welcome/ },
  { role: "secretary", path: "/members", heading: "Members" },
  { role: "secretary", path: "/members?show=excused", heading: "Members" },
  { role: "secretary", path: "/members/new", heading: "Add a member" },
  { role: "secretary", path: "/members/import", heading: "Import from Excel" },
  { role: "secretary", path: "/departments", heading: "Departments" },
  { role: "dept-head", path: "/departments", heading: "Choir" },
  { role: "admin", path: "/settings", heading: "Settings" },
  { role: "admin", path: "/settings?tab=users", heading: "Settings" },
  { role: "admin", path: "/settings?tab=branches", heading: "Settings" },
];

for (const screen of screens) {
  test(`${screen.role} ${screen.path} is accessible and fits`, async ({ page }, testInfo) => {
    await signInAs(page, screen.role);
    for (const width of widths) {
      await setWidth(page, width);
      await page.goto(screen.path);
      await expect(page.getByRole("heading", { level: 1, name: screen.heading })).toBeVisible();
      await check(page);
      if (width === 390 || width === 1440) {
        const name = screen.path.replace(/[/?=]+/g, "-") || "-home";
        await saveScreenshot(page, testInfo, `church-${screen.role}${name}-${width}`);
      }
    }
  });
}

test("a member's record, its forms and a department are accessible and fit", async ({
  page,
}, testInfo) => {
  await signInAs(page, "admin");
  await open(page, "/members?q=Grace");
  await page.getByRole("link", { name: "Grace Toe" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Grace Toe" })).toBeVisible();
  for (const width of widths) {
    await setWidth(page, width);
    await check(page);
    if (width === 390 || width === 1440)
      await saveScreenshot(page, testInfo, `church-admin-member-${width}`);
  }
  await setWidth(page, 390);
  for (const button of ["Record an excuse", "Add a member", "Add a child"]) {
    await page.getByRole("button", { name: button }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await check(page);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
  }
  await page.getByRole("link", { name: "Choir" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Choir" })).toBeVisible();
  for (const width of widths) {
    await setWidth(page, width);
    await check(page);
    if (width === 390 || width === 1440)
      await saveScreenshot(page, testInfo, `church-admin-department-${width}`);
  }
});
