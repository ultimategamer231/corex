import { expect, test } from "@playwright/test";

// The opening screen on phones. It never shows in automated browsers, so the pages under
// test are not covered; here the browser says it is an ordinary one.
test.describe("opening screen", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("shows once on a phone, then gives way to the page", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "webdriver", { get: () => false });
      // Whether the page's own script turned it on, however quickly it leaves again.
      const seen = new MutationObserver((changes) => {
        if (changes.some((c) => c.attributeName === "data-on"))
          document.documentElement.dataset.openerSeen = "yes";
      });
      seen.observe(document, { attributes: true, subtree: true, attributeFilter: ["data-on"] });
    });
    const opener = page.locator(".opener");
    const root = page.locator("html");
    await page.goto("/login");
    await expect(root).toHaveAttribute("data-opener-seen", "yes");
    await expect(opener).toBeHidden({ timeout: 5_000 });
    await page.getByLabel("Email").fill("someone@example.com");

    await page.reload();
    await page.waitForLoadState("load");
    await expect(opener).toBeHidden();
    await expect(root).not.toHaveAttribute("data-opener-seen", "yes");
  });

  test("does not show on a computer", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() =>
      Object.defineProperty(navigator, "webdriver", { get: () => false }),
    );
    await page.goto("/login");
    await expect(page.locator(".opener")).not.toHaveAttribute("data-on");
  });
});
