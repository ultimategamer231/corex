import { execFileSync } from "node:child_process";
import { type BrowserContext, expect, type Page } from "@playwright/test";
import { outboxItems } from "../helpers";
import { open, type Role, signInAs as signIn } from "../hotel/helpers";

export const SCHEMA = "e2e_hotel_offline";

/** Builds the fixture hotel anew. */
export const seed = () =>
  execFileSync(
    "node",
    ["packages/db/src/cli/fixture.ts", "--schema", SCHEMA, "--product", "hotel"],
    { stdio: "inherit" },
  );

export async function signInAs(page: Page, role: Role) {
  await signIn(page, role, SCHEMA);
  // From now on the pages go through the service worker.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise((resolve) =>
        navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }),
      );
  });
}

/** What the device keeps, as text; empty when it keeps nothing. */
export const kept = (page: Page): Promise<string> =>
  page.evaluate(async () => {
    const file = await (await caches.open("hotel-desk")).match("/hotel-desk.json");
    return file ? file.text() : "";
  });

/** Everything of this site that a person with the computer could read. */
export const everythingStored = (page: Page): Promise<string> =>
  page.evaluate(async () => {
    const found = [JSON.stringify(localStorage), JSON.stringify(sessionStorage), document.cookie];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        if (/\.(js|css|woff2|png|svg)$/.test(new URL(request.url).pathname)) continue;
        found.push(request.url, (await (await cache.match(request))?.text()) ?? "");
      }
    }
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(name ?? "");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(new Error("closed"));
      });
      for (const store of db.objectStoreNames) {
        const rows = await new Promise<unknown[]>((resolve) => {
          const request = db.transaction(store).objectStore(store).getAll();
          request.onsuccess = () => resolve(request.result as unknown[]);
        });
        found.push(JSON.stringify(rows));
      }
      db.close();
    }
    return found.join("\n");
  });

/** Cuts the internet and goes on without it, from the page that is open. */
export async function cut(page: Page, context: BrowserContext) {
  await context.setOffline(true);
  await page.getByRole("button", { name: "Go on without internet" }).click();
  await expect(page.getByText(/^No internet since .* Go on working$/)).toBeVisible();
}

/** Back again: everything is sent, and the page comes from the server. */
export async function reconnect(page: Page, context: BrowserContext) {
  await context.setOffline(false);
  // The page goes back to the server by itself in between, which ends a question to the old one.
  await expect
    .poll(() => outboxItems(page, "hotel").catch(() => ["the page changes"]), { timeout: 30_000 })
    .toHaveLength(0);
  // Everything is sent before the page of the server has replaced the one of the device.
  await expect(page.getByText(/^No internet since/)).toHaveCount(0);
  await expect(page).not.toHaveTitle(/without internet$/);
  await page.waitForLoadState("networkidle");
}

export { open };
