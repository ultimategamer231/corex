/// <reference lib="webworker" />
// The service worker (TOOL-03): a tool that was opened once also works without internet.
// It keeps Corex's own page files only, never something a person typed or opened.
import {
  CacheFirst,
  ExpirationPlugin,
  NetworkFirst,
  NetworkOnly,
  type PrecacheEntry,
  Serwist,
  type SerwistGlobalConfig,
} from "serwist";
import { FILES_CACHE, KEEP_MESSAGE, PAGES_CACHE, isKeptPage, isPageFile } from "../lib/offline";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const day = 24 * 60 * 60;

/** Files and pages are kept under their bare address, whatever stood behind the "?". */
const bareAddress = {
  cacheKeyWillBeUsed: ({ request }: { request: Request }) => {
    const url = new URL(request.url);
    return Promise.resolve(url.origin + url.pathname);
  },
};

/**
 * A background helper finds out what to do from the part of its address behind "#". An answer
 * from the memory carries its own address, without that part, so it is handed out without one:
 * then the browser keeps the address that was asked for.
 */
const keepWholeAddress = {
  handlerWillRespond: ({ request, response }: { request: Request; response: Response }) => {
    const { status, statusText, headers } = response;
    return Promise.resolve(
      request.destination === "worker" && response.ok
        ? new Response(response.body, { status, statusText, headers })
        : response,
    );
  },
};

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    {
      // File names change with their content, so a kept copy is always the right one.
      matcher: ({ url, sameOrigin }) => sameOrigin && isPageFile(url.pathname),
      handler: new CacheFirst({
        cacheName: FILES_CACHE,
        plugins: [
          bareAddress,
          keepWholeAddress,
          new ExpirationPlugin({ maxEntries: 400, maxAgeSeconds: 180 * day }),
        ],
      }),
    },
    {
      matcher: ({ url, sameOrigin, request }) =>
        sameOrigin && request.mode === "navigate" && isKeptPage(url.pathname),
      handler: new NetworkFirst({
        cacheName: PAGES_CACHE,
        networkTimeoutSeconds: 6,
        matchOptions: { ignoreVary: true },
        plugins: [bareAddress],
      }),
    },
    { matcher: () => true, handler: new NetworkOnly() },
  ],
  fallbacks: {
    entries: [{ url: "/~offline", matcher: ({ request }) => request.destination === "document" }],
  },
});

/**
 * On the first visit the page loads before this worker runs, so the page sends the list of
 * its own files and they are kept from the browser's memory, without loading them twice.
 */
self.addEventListener("message", (event) => {
  const data = event.data as { type?: unknown; page?: unknown; files?: unknown } | null;
  if (data?.type !== KEEP_MESSAGE) return;
  const { page, files } = data;
  event.waitUntil(
    (async () => {
      const kept = await caches.open(FILES_CACHE);
      if (Array.isArray(files)) {
        await Promise.all(
          files.map(async (file) => {
            const url = new URL(String(file), self.location.origin);
            const address = self.location.origin + url.pathname;
            if (!isPageFile(url.pathname) || (await kept.match(address))) return;
            const answer = await fetch(url.pathname + url.search, { cache: "force-cache" });
            if (answer.ok) await kept.put(address, answer);
          }),
        );
      }
      if (typeof page === "string" && isKeptPage(page)) {
        const pages = await caches.open(PAGES_CACHE);
        const address = new URL(page, self.location.origin).href;
        if (!(await pages.match(address))) {
          const answer = await fetch(address);
          if (answer.ok && !answer.redirected) await pages.put(address, answer);
        }
      }
      event.source?.postMessage({ type: KEEP_MESSAGE, page });
    })(),
  );
});

serwist.addEventListeners();
