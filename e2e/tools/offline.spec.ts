import { expect, type Page, test } from "@playwright/test";
import { keptForOffline } from "./network";

async function goOffline(page: Page, path: string) {
  await keptForOffline(page, path);
  await page.context().setOffline(true);
}

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

test("a tool that was opened once works without internet (TOOL-03)", async ({ page }) => {
  await page.goto("/qr");
  await page.getByLabel("Website address").fill("https://example.com/first");
  await expect(page.getByRole("img", { name: "QR code" })).toBeVisible();
  await page.waitForTimeout(400);
  await goOffline(page, "/qr");
  await page.reload();
  await expect(page.getByText("No internet, still works")).toBeVisible();
  await expect(page.getByLabel("Website address")).toHaveValue("https://example.com/first");
  await page.getByLabel("Website address").fill("https://example.com/without-internet");
  await expect(page.getByRole("img", { name: "QR code" })).toBeVisible();
});

test("a page that was never opened says what to do", async ({ page }) => {
  await page.goto("/");
  await goOffline(page, "/");
  await page.goto("/qr");
  await expect(
    page.getByRole("heading", { name: "This page needs internet the first time" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Go to the front page" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Make it on your phone");
});
