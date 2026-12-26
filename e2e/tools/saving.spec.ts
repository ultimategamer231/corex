import { expect, type Page, test } from "@playwright/test";

const box = (page: Page) => page.getByLabel("Website address");
const secret = "https://example.com/my-secret-page";

/** Everything the browser keeps for this website, as one text. */
async function stored(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const found: unknown[] = [{ ...localStorage }, { ...sessionStorage }, document.cookie];
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(name ?? "");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(new Error("not readable"));
      });
      for (const shelf of db.objectStoreNames)
        found.push(
          await new Promise((resolve) => {
            const all = db.transaction(shelf).objectStore(shelf).getAll();
            all.onsuccess = () => resolve(all.result);
          }),
        );
      db.close();
    }
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        const answer = await cache.match(request);
        found.push(request.url, request.url.includes("/_next/") ? "" : await answer?.text());
      }
    }
    return JSON.stringify(found);
  });
}

test.describe("on a phone", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test("work is saved while typing and found again (TOOL-04)", async ({ page }) => {
    await page.goto("/qr");
    await expect(page.getByText("Saved on this phone only")).toBeVisible();
    await expect(page.getByText("Is this your own computer?")).toBeHidden();
    await box(page).fill(secret);
    await expect.poll(() => stored(page)).toContain(secret);
    await page.reload();
    await expect(box(page)).toHaveValue(secret);
  });

  test("closing the page at once loses nothing", async ({ page, context }) => {
    await page.goto("/qr");
    await expect(box(page)).toBeEnabled();
    await box(page).fill(secret);
    const next = await context.newPage();
    await page.close({ runBeforeUnload: true });
    await next.goto("/qr");
    await expect(box(next)).toHaveValue(secret);
  });

  test("'Clear everything' leaves nothing, also in a second tab", async ({ page, context }) => {
    await page.goto("/qr");
    await box(page).fill(secret);
    await expect.poll(() => stored(page)).toContain(secret);
    const second = await context.newPage();
    await second.goto("/qr");
    await expect(box(second)).toHaveValue(secret);
    await page.bringToFront();
    await page.getByRole("button", { name: "Clear everything" }).click();
    const sheet = page.getByRole("dialog", { name: "Clear everything on this phone?" });
    await expect(sheet.getByText("The QR code you are making")).toBeVisible();
    await sheet.getByRole("button", { name: "Clear everything" }).click();
    await expect(sheet).toBeHidden();
    await expect(box(page)).toHaveValue("");
    await expect(box(second)).toHaveValue("");
    await page.waitForTimeout(600);
    expect(await stored(page)).not.toContain(secret);
    await page.reload();
    await expect(box(page)).toHaveValue("");
  });
});

test.describe("on a computer", () => {
  test("nothing is written before the answer, and 'mine' saves it", async ({ page }) => {
    await page.goto("/qr");
    await expect(page.getByRole("heading", { name: "Is this your own computer?" })).toBeVisible();
    await expect(page.getByText("Nothing is kept on this computer")).toBeVisible();
    await box(page).fill(secret);
    await page.waitForTimeout(600);
    expect(await stored(page)).not.toContain(secret);
    await page.getByRole("button", { name: "It is mine. Save my work here." }).click();
    await expect(page.getByText("Saved on this computer only")).toBeVisible();
    await page.reload();
    await expect(box(page)).toHaveValue(secret);
  });

  test("a shared computer keeps nothing at all", async ({ page }) => {
    await page.goto("/qr");
    await page.getByRole("button", { name: "It is shared. Do not save anything." }).click();
    await box(page).fill(secret);
    await page.waitForTimeout(600);
    expect(await stored(page)).not.toContain(secret);
    await page.reload();
    await expect(box(page)).toHaveValue("");
    await expect(page.getByRole("heading", { name: "Is this your own computer?" })).toBeVisible();
  });

  test("the answer can be changed at the top, and shared removes the saved work", async ({
    page,
  }) => {
    await page.goto("/qr");
    await page.getByRole("button", { name: "It is mine. Save my work here." }).click();
    await box(page).fill(secret);
    await expect.poll(() => stored(page)).toContain(secret);
    await page.getByRole("button", { name: "Change" }).click();
    await page.getByRole("button", { name: "It is shared. Do not save anything." }).click();
    await expect(page.getByText("Nothing is kept on this computer")).toBeVisible();
    expect(await stored(page)).not.toContain(secret);
    await expect(box(page)).toHaveValue(secret);
  });
});
