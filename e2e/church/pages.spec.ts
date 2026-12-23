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
import { type Role, signInAs } from "./helpers";

async function check(page: Page) {
  await expectNoSeriousA11yViolations(page);
  await expectNoHorizontalOverflow(page);
  await expectTouchTargets(page);
}

const screens: { role: Role; path: string; heading: string | RegExp }[] = [
  { role: "admin", path: "/", heading: /^Welcome/ },
  { role: "usher", path: "/", heading: /^Welcome/ },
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
