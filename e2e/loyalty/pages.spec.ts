// Every Loyalty screen: accessibility, layout and touch targets at every width.
import { expect, type Page, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";
import { find, joinAsGuest, open, type Role, signInAs, stamp } from "./helpers";

async function check(page: Page) {
  await expectNoSeriousA11yViolations(page);
  await expectNoHorizontalOverflow(page);
  await expectTouchTargets(page);
}

const screens: { role: Role; path: string; heading: string | RegExp }[] = [
  { role: "waiter", path: "/stamp", heading: "Add a stamp" },
  { role: "waiter", path: "/stamp/new", heading: "Add a guest" },
  { role: "waiter", path: "/redeem", heading: "Give a reward" },
  { role: "owner", path: "/today", heading: "Today" },
  { role: "waiter", path: "/menu", heading: "Menu" },
  { role: "manager", path: "/menu", heading: "Menu" },
  { role: "manager", path: "/menu/new", heading: "Add a dish" },
  { role: "manager", path: "/menu/try", heading: "Try the assistant" },
  { role: "owner", path: "/", heading: /^Good / },
  { role: "manager", path: "/guests", heading: "Guests" },
  { role: "owner", path: "/card", heading: "Stamp card" },
  { role: "manager", path: "/tables", heading: "QR codes" },
  { role: "manager", path: "/messages", heading: "Messages" },
  { role: "manager", path: "/messages?tab=sent", heading: "Messages" },
  { role: "manager", path: "/ratings", heading: "Ratings" },
  { role: "owner", path: "/settings?tab=messages", heading: "Settings" },
  { role: "manager", path: "/reports", heading: "Reports" },
  { role: "owner", path: "/settings", heading: "Settings" },
  { role: "owner", path: "/settings?tab=staff", heading: "Settings" },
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
        await saveScreenshot(page, testInfo, `loyalty-${screen.role}${name}-${width}`);
      }
    }
  });
}

test("a guest's record is accessible and fits", async ({ page }, testInfo) => {
  await signInAs(page, "manager");
  await open(page, "/guests?q=Fatu");
  await page.getByRole("link", { name: "Fatu Sheriff" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Fatu Sheriff" })).toBeVisible();
  for (const width of widths) {
    await setWidth(page, width);
    await check(page);
    if (width === 390 || width === 1440)
      await saveScreenshot(page, testInfo, `loyalty-manager-guest-${width}`);
  }
});

test("a found guest with a reward fits", async ({ page }, testInfo) => {
  await signInAs(page, "waiter");
  await open(page, "/redeem");
  await find(page, "0880004410"); // Fatu Sheriff, nine stamps
  await page.getByLabel(/Bill amount/).fill("24");
  for (const width of widths) {
    await setWidth(page, width);
    await check(page);
    if (width === 390) await saveScreenshot(page, testInfo, "loyalty-waiter-found-390");
  }
});

test("the join page is accessible and fits", async ({ page }, testInfo) => {
  for (const width of widths) {
    await setWidth(page, width);
    await open(page, "/t/table04");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Eat with us, and the 5th visit is half price.",
    );
    await check(page);
    if (width === 390) await saveScreenshot(page, testInfo, "loyalty-guest-join-390");
  }
});

for (const path of ["/me", "/me/settings", "/me/invite", "/link/none", "/stop/none"]) {
  test(`the guest's ${path} is accessible and fits`, async ({ page }, testInfo) => {
    await joinAsGuest(page, "Massa Gray");
    for (const width of widths) {
      await setWidth(page, width);
      await open(page, path);
      await check(page);
      if (width === 390)
        await saveScreenshot(page, testInfo, `loyalty-guest${path.replace(/\//g, "-")}-390`);
    }
  });
}

test("a conversation about the menu is accessible and fits", async ({ page }, testInfo) => {
  await joinAsGuest(page, "Finda Koroma");
  await open(page, "/me/menu?view=all");
  await check(page);
  await saveScreenshot(page, testInfo, "loyalty-guest-me-menu-all");
  await open(page, "/me/menu");
  await page.getByRole("textbox").fill("I have $10 and I don't eat meat. What can I get?");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("log").getByRole("listitem").first()).toBeVisible();
  for (const width of widths) {
    await setWidth(page, width);
    await check(page);
    if (width === 390) await saveScreenshot(page, testInfo, "loyalty-guest-me-menu-390");
  }
});

test("rating a visit is accessible and fits", async ({ page, browser, baseURL }, testInfo) => {
  const code = await joinAsGuest(page, "Oretha Wesseh");
  const waiter = await browser.newPage({ baseURL });
  await signInAs(waiter, "waiter");
  await stamp(waiter, code);
  await waiter.context().close();
  for (const width of widths) {
    await setWidth(page, width);
    await open(page, "/me/rate");
    await page.getByRole("radio", { name: "4 stars" }).check({ force: true });
    await check(page);
    if (width === 390) await saveScreenshot(page, testInfo, "loyalty-guest-me-rate-390");
  }
});
