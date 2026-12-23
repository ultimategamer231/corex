"use client";

/** Where public/my-sw.js looks. */
export const MY_PAGES = "my-pages";
const MY_FILES = "my-files";

/**
 * Keeps a page on this device so it opens without internet; true when it is there. Moving
 * around inside the app never fetches whole pages, so the service worker alone would not
 * have them. `files` also keeps the scripts and styles the page names, where no service
 * worker brought them. The page comes last: one that is kept always has its files.
 */
export async function keepPage(name: string, path: string, files = false): Promise<boolean> {
  if (typeof caches === "undefined") return false;
  try {
    const page = await fetch(path);
    if (page.status !== 200 || page.redirected) return false;
    if (files) {
      const cache = await caches.open(MY_FILES);
      const text = await page.clone().text();
      const named = text.match(/\/_next\/static\/[\w./~%-]+\.(?:js|css|woff2)/g) ?? [];
      await Promise.all(
        [...new Set(named)].map(async (path) => {
          if (!(await cache.match(path))) await cache.add(path);
        }),
      );
    }
    await (await caches.open(name)).put(path, page);
    return true;
  } catch {
    // No storage or no connection: the page needs the internet next time.
    return false;
  }
}

/** Whether a page was kept before; without internet it cannot be fetched again. */
export async function hasPage(name: string, path: string): Promise<boolean> {
  if (typeof caches === "undefined") return false;
  try {
    return Boolean(await (await caches.open(name)).match(path));
  } catch {
    return false;
  }
}

/** When this phone no longer opens anybody's page. */
export async function dropPages(): Promise<void> {
  if (typeof caches !== "undefined") await caches.delete(MY_PAGES).catch(() => false);
}
