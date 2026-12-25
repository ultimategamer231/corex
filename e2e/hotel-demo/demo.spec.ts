// The Hotel demo, Corex Guesthouse: the roles and tours, a guest who books on their own phone and
// the front desk that sees it, sample data that stays whole, and no real number anywhere.
import { randomInt } from "node:crypto";
import { type Browser, devices, expect, type Page, test } from "@playwright/test";
import { DEMOS } from "../../packages/core/src/demo";
import { demoLogin, demoTests } from "../demo";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";
import { chooseDays, open } from "../hotel/helpers";

demoTests({ demo: "hotel", home: /^Good (morning|afternoon|evening)|^Dashboard/, quote: "hotel" });

/** Any role: each has its own first page, after the question on the sign-in page. */
const logInAs = demoLogin({ demo: "hotel", home: /^(?!Who would)/ });
const { defaultBrowserType: _, ...phone } = devices["Pixel 7"];

/** A visitor who looks at the booking page on a phone, without an account. */
async function guestPhone(browser: Browser): Promise<Page> {
  const context = await browser.newContext({
    ...phone,
    baseURL: test.info().project.use.baseURL,
    extraHTTPHeaders: { "x-forwarded-for": `10.9.${randomInt(256)}.${randomInt(1, 255)}` },
  });
  await context.addInitScript(() => localStorage.setItem("corex-tour-hotel-guest-v1", "1"));
  return context.newPage();
}

test("a guest books on the phone and the front desk sees it", async ({ page, browser }) => {
  test.slow();
  const guest = await guestPhone(browser);
  await open(guest, "/login");
  await guest.getByRole("button", { name: "Log in as Guest", exact: true }).click();
  await expect(guest).toHaveURL(/\/book$/, { timeout: 15_000 });
  await expectNoSeriousA11yViolations(guest);
  // After the full weekend.
  const iso = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  await chooseDays(guest, iso(21), iso(22));
  await guest.getByRole("radio").first().check({ force: true });
  await guest.getByRole("button", { name: "Go on with this room" }).click();
  await expect(guest.getByText("In this demo, send nothing")).toBeVisible();
  const name = `Visitor ${String(randomInt(1000, 9999))}`;
  await guest.getByLabel(/^Your name/).fill(name);
  await guest.getByLabel(/^Phone or WhatsApp/).fill("0770123456");
  await guest.getByRole("button", { name: "Book the room" }).click();
  await expect(guest.getByRole("heading", { name: "Booked, Visitor" })).toBeVisible();
  await expect(guest.locator("a[href^='tel:'], a[href*='wa.me']")).toHaveCount(0);

  await logInAs(page, "Front desk");
  await open(page, `/bookings?q=${encodeURIComponent(name)}`);
  await page
    .getByRole("link", { name: new RegExp(name) })
    .first()
    .click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  // The number that was typed is not kept.
  await expect(page.locator("main")).not.toContainText("770 123 456");
  await expect(page.locator("a[href^='tel:'], a[href*='wa.me']")).toHaveCount(0);
  await guest.context().close();
});

test("the guest's tour has two stops, without a menu to point at", async ({ page }) => {
  await setWidth(page, 390);
  await logInAs(page, "Guest", "When do you come?");
  await page.getByRole("button", { name: "Take the tour" }).click();
  await page.getByRole("button", { name: "Start the tour" }).click();
  for (const title of ["No app and no account", "The booking goes to the front desk"]) {
    const card = page.getByRole("dialog", { name: title });
    await expect(card).toBeInViewport({ ratio: 1 });
    // A stop opens its page again, and the title comes with it.
    await expect(page).toHaveTitle("Corex Guesthouse");
    await expectNoSeriousA11yViolations(page);
    await card.getByRole("button", { name: "Next stop" }).click();
  }
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("no sample number can be called or messaged by accident", async ({ page }) => {
  test.slow();
  await logInAs(page, "Manager");
  for (const path of ["/bookings", "/guests", "/companies", "/halls", "/bills", "/messages"]) {
    await open(page, path);
    const first = page.locator(`main a[href^='${path}/']`).first();
    if (path !== "/messages" && (await first.count()) > 0) {
      await first.click();
      await page.waitForLoadState("networkidle");
    }
    await expect(page.locator("a[href^='tel:'], a[href*='wa.me/2']")).toHaveCount(0);
  }
});

test("settings are shown, and closed", async ({ page }) => {
  await logInAs(page, "Owner");
  for (const tab of ["", "?tab=features", "?tab=times", "?tab=online", "?tab=computers"]) {
    await open(page, `/settings${tab}`);
    await expect(page.locator("main")).toContainText("Saving them is turned off in the demo");
  }
  await open(page, "/settings");
  await page.getByRole("button", { name: "Save", exact: true }).first().click();
  await expect(page.getByText("This is turned off in the demo.").first()).toBeVisible();
});

const screens: { role: string; paths: string[] }[] = [
  {
    role: "Owner",
    paths: ["/", "/reports", "/reports?report=money", "/activity", "/prices", "/settings"],
  },
  {
    role: "Manager",
    paths: ["/", "/attention", "/close", "/calendar", "/halls", "/companies", "/expenses"],
  },
  { role: "Front desk", paths: ["/today", "/rooms", "/bookings", "/bills", "/messages"] },
  { role: "Housekeeper", paths: ["/clean", "/repairs", "/found"] },
  { role: "Restaurant", paths: ["/orders/new", "/orders", "/menu"] },
  { role: "Guest", paths: ["/book", "/book/rooms"] },
];

for (const { role, paths } of screens)
  test(`demo ${role}: every page is accessible and fits`, async ({ page }, testInfo) => {
    test.setTimeout(240_000);
    await logInAs(page, role);
    for (const path of paths)
      for (const width of widths) {
        await setWidth(page, width);
        await open(page, path);
        await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
        await expectNoSeriousA11yViolations(page);
        await expectNoHorizontalOverflow(page);
        await expectTouchTargets(page);
        if (width === 390 || width === 1440)
          await saveScreenshot(
            page,
            testInfo,
            `hotel-demo-${role.toLowerCase().replaceAll(" ", "-")}${path.replaceAll(/[^a-z]+/g, "-")}-${width}`,
          );
      }
  });

test("every role has a line on the sign-in page", () => {
  for (const a of DEMOS.hotel.accounts) expect(a.summary).toBeTruthy();
});
