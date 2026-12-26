import { expect, type Page, type TestInfo } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";

/** Schema the Hotel app is built against for end-to-end tests (scripts/school-env.mjs). */
export const SCHEMA = "e2e_hotel";
export const PASSWORD = "Test@2026pass";

export type Role = "admin" | "manager" | "front-desk" | "housekeeper" | "restaurant";
export const ROLES: readonly Role[] = [
  "admin",
  "manager",
  "front-desk",
  "housekeeper",
  "restaurant",
];

/** Fixture sign-in for a role (packages/db/src/fixtures/hotel.ts). */
export function emailFor(role: Role, schema = SCHEMA): string {
  return `${role}@${schema.replace(/_/g, "-")}.corex.test`;
}

/** Navigates and waits until the page is interactive (forms are hydrated). */
export async function open(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
}

export async function signInAs(page: Page, role: Role, schema = SCHEMA) {
  await open(page, "/login");
  await page.getByLabel("Email").fill(emailFor(role, schema));
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  // Signing in can take a few seconds while other tests load the server.
  await expect(page).not.toHaveURL(/\/login/, { timeout: 15_000 });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

/** Somebody else on the same page object. */
export async function switchTo(page: Page, role: Role) {
  await page.context().clearCookies();
  await signInAs(page, role);
}

export async function check(page: Page) {
  // A message that is just appearing or fading is half see-through; measure before or after.
  const toasts = page.locator("[data-sonner-toast]");
  await page.waitForFunction(() =>
    [...document.querySelectorAll("[data-sonner-toast]")].every(
      (t) => getComputedStyle(t).opacity === "1",
    ),
  );
  const shown = await toasts.count();
  try {
    await expectNoSeriousA11yViolations(page);
  } catch (error) {
    // It began to fade while the page was measured: measure once more without it.
    if (shown === 0) throw error;
    await expect(toasts).toHaveCount(0, { timeout: 10_000 });
    await expectNoSeriousA11yViolations(page);
  }
  await expectNoHorizontalOverflow(page);
  await expectTouchTargets(page);
}

/** The open page at every width, with a picture of the phone and the computer. */
export async function look(page: Page, testInfo: TestInfo, name: string) {
  for (const width of widths) {
    await setWidth(page, width);
    await check(page);
    if (width === 390 || width === 1440)
      await saveScreenshot(page, testInfo, `hotel-${name}-${width}`);
  }
}

/** Opens each form of a page on a phone, checks it, and closes it again. */
export async function lookAtForms(page: Page, testInfo: TestInfo, buttons: (string | RegExp)[]) {
  await setWidth(page, 390);
  for (const button of buttons) {
    await page.getByRole("button", { name: button }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await check(page);
    await saveScreenshot(page, testInfo, `hotel-form-${String(button).replace(/\W+/g, "-")}`);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
  }
}

let numbers = 0;
/** Different in every test and every run. */
export function unique(): string {
  numbers += 1;
  return `${Date.now()}${process.pid}${numbers}`.slice(-7);
}

/** A day as the calendar of the booking page says it. */
const spoken = (day: string) =>
  new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  })
    .format(new Date(`${day}T00:00:00Z`))
    .replace(",", "");

/** Chooses days in the calendar, as a guest does. */
export async function chooseDays(page: Page, from: string, until: string) {
  await open(page, "/book");
  for (const day of [from, until]) {
    const button = page.getByRole("button", { name: spoken(day) });
    for (let i = 0; i < 6 && !(await button.isVisible()); i += 1)
      await page.getByRole("button", { name: "The next month" }).click();
    await button.click();
  }
  await page.getByRole("button", { name: /^See rooms for/ }).click();
  await expect(page.getByRole("heading", { name: "Choose a room" })).toBeVisible();
}
