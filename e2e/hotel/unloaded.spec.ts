// Slow internet: somebody presses the button before the scripts are there. What they typed must
// not end in the address, where the browser's history and the server's logs keep it.
import { expect, test } from "@playwright/test";

test.use({ javaScriptEnabled: false });

test("a form that is sent too early does not show the password", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("somebody@example.com");
  await page.getByLabel("Password").fill("Secret@2026pass");
  const sent = page.waitForRequest((request) => request.isNavigationRequest());
  await page.getByRole("button", { name: "Sign in" }).click();
  expect((await sent).method()).toBe("POST");
  await expect(page.getByLabel("Password")).toHaveValue("");
  expect(page.url()).toMatch(/\/login$/);
});
