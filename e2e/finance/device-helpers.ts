// What the tests of a device without internet share.
import { type Browser, expect, type Page, type TestInfo } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";
import { open, type Role, signInAs } from "./helpers";

export const PASSWORD = "seven green mangoes";
export const mark = () => Date.now().toString(36);
export const heading = (page: Page, name: string | RegExp) =>
  expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
/** Opens a page of the desk without loading anything again, as its links do. */
export async function go(page: Page, path: string, title: string | RegExp) {
  await page.evaluate((path) => {
    history.pushState(null, "", path);
    dispatchEvent(new PopStateEvent("popstate"));
  }, path);
  await heading(page, title);
}
export async function fits(page: Page, info: TestInfo, shot: string) {
  await expectNoSeriousA11yViolations(page);
  for (const width of widths) {
    await setWidth(page, width);
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page);
    if (width === 390 || width === 1440) await saveScreenshot(page, info, `${shot}-${width}`);
  }
}
export async function chooseWord(page: Page, label: "Password" | "PIN", word: string) {
  const form = page.getByRole("form", { name: "How it opens without internet" });
  await form.getByLabel(`${label} for this device`).fill(word);
  await form.getByLabel("Once more").fill(word);
  await form.getByRole("button", { name: "Save" }).click();
  await expect(
    page.getByText(`Opens with your ${label} for this device`.replace("Password", "password")),
  ).toBeVisible();
}
/** An owner's own device: allowed at once. */
export async function ownerDevice(page: Page, name: string) {
  await signInAs(page, "owner");
  await open(page, "/device");
  await page.getByLabel("Name of this device").fill(name);
  await page.getByRole("button", { name: "Use this device without internet" }).click();
  await expect(page.getByRole("heading", { name: "How it opens without internet" })).toBeVisible({
    timeout: 15_000,
  });
  await page.evaluate(() => navigator.serviceWorker.ready);
}
export async function other(browser: Browser, role: Role) {
  const page = await (await browser.newContext()).newPage();
  await signInAs(page, role);
  return page;
}
