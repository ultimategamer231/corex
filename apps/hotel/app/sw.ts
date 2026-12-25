/// <reference lib="webworker" />
// Service worker (SPEC.md 10.2): caches the app shell and static assets, keeps the
// few pages that work offline, and shows /~offline for any other page.
import { withoutDocuments } from "@corex/core/offline/worker";
import { defaultCache } from "@serwist/turbopack/worker";
import { NetworkOnly, type PrecacheEntry, Serwist, type SerwistGlobalConfig } from "serwist";
import { neverStored } from "../lib/offline-pages";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

/** A bill or a receipt on paper: made on the server, and that may take a while. */
const isPaper = (pathname: string) => /^\/bills\/[^/]+\/(pdf|receipt\/)/.test(pathname);

/** Requests that always go to the network and are never kept on the device. */
const NEVER_STORED: ((options: { url: URL; sameOrigin: boolean }) => boolean)[] = [
  // Files are served from storage on another origin.
  ({ sameOrigin }) => !sameOrigin,
  // Everything about guests and money comes from the server (lib/offline-pages.ts).
  ({ url: { pathname } }) => neverStored(pathname),
];

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  // The scripts and the empty offline page hold nothing about anybody. In a cache with such a
  // name (KEPT_CACHE in packages/core) they stay when somebody signs out, so the next person can work without internet too.
  precacheOptions: { cacheName: "corex-keep-hotel" },
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    // A connection that says it is there and does nothing: after 15 seconds the desk goes on
    // without it. A document to print may take longer.
    {
      matcher: ({ request, sameOrigin, url: { pathname } }) =>
        sameOrigin && request.destination === "document" && !isPaper(pathname),
      handler: new NetworkOnly({ networkTimeoutSeconds: 15 }),
    },
    ...NEVER_STORED.map((matcher) => ({ matcher, handler: new NetworkOnly() })),
    // Documents at any other address are answered but not kept.
    ...withoutDocuments(defaultCache),
  ],
  fallbacks: {
    entries: [{ url: "/~offline", matcher: ({ request }) => request.destination === "document" }],
  },
});

serwist.addEventListeners();
