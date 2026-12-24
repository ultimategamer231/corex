// The service worker of the members' pages (/my). It is small on purpose: a member's phone
// downloads nothing it did not open. Without internet it shows the card for the door
// (/my/card) and the Bible. Giving and events are never kept on the phone.
const PAGES = "my-pages";
const FILES = "my-files";
/** Files of older versions go once there are more than this. */
const MOST_FILES = 160;
const WAIT_MS = 10_000;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

/** Waits for an answer to begin; a page that is on its way is never cut off. */
async function online(request) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), WAIT_MS);
  try {
    return await fetch(request, { signal: stop.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function bible(request) {
  const cache = await caches.open(PAGES);
  try {
    const answer = await online(request);
    if (answer.status === 200 && !answer.redirected) await cache.put("/my/bible", answer.clone());
    return answer;
  } catch {
    return (await cache.match("/my/bible")) ?? card();
  }
}

async function card() {
  const kept = await (await caches.open(PAGES)).match("/my/card");
  if (kept) return kept;
  return new Response(
    '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>No internet</title><body style="font:18px/1.5 sans-serif;margin:15vh auto;max-width:22rem;padding:0 1rem"><h1>No internet</h1><p>Open this page again once you are connected.</p></body></html>',
    { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}

async function page(request, path) {
  try {
    return await online(request);
  } catch {
    // The kept page belongs to its own address.
    return path === "/my/card" ? card() : Response.redirect("/my/card", 302);
  }
}

async function file(request) {
  const cache = await caches.open(FILES);
  const kept = await cache.match(request);
  if (kept) return kept;
  const answer = await fetch(request);
  if (answer.status === 200) {
    await cache.put(request, answer.clone());
    const all = await cache.keys();
    await Promise.all(
      all.slice(0, Math.max(0, all.length - MOST_FILES)).map((k) => cache.delete(k)),
    );
  }
  return answer;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_next/static/")) event.respondWith(file(request));
  else if (request.mode === "navigate" && !url.pathname.endsWith("/pdf"))
    event.respondWith(url.pathname === "/my/bible" ? bible(request) : page(request, url.pathname));
});
