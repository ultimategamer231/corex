"use client";

/** Where public/my-sw.js looks. */
export const MY_PAGES = "my-pages";
const MY_FILES = "my-files";

async function put(name: string, path: string): Promise<Response | null> {
  const answer = await fetch(path);
  if (answer.status !== 200 || answer.redirected) return null;
  await (await caches.open(name)).put(path, answer.clone());
  return answer;
}

/**
 * Keeps a page on this device so it opens without internet. Moving around inside the app
 * never fetches whole pages, so the service worker alone would not have them. `files` also
 * keeps the scripts and styles the page names, where no service worker brought them.
 */
export async function keepPage(name: string, path: string, files = false): Promise<void> {
  if (typeof caches === "undefined") return;
  try {
    const page = await put(name, path);
    if (!page || !files) return;
    const cache = await caches.open(MY_FILES);
    const named = (await page.text()).match(/\/_next\/static\/[\w./~%-]+\.(?:js|css|woff2)/g) ?? [];
    await Promise.all(
      [...new Set(named)].map(async (path) => {
        if (!(await cache.match(path))) await cache.add(path);
      }),
    );
  } catch {
    // No storage or no connection: the page needs the internet next time.
  }
}

/** When this phone no longer opens anybody's page. */
export async function dropPages(): Promise<void> {
  if (typeof caches !== "undefined") await caches.delete(MY_PAGES).catch(() => false);
}
