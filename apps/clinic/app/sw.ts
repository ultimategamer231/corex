/// <reference lib="webworker" />
// Service worker (SPEC.md 10.2): caches the app shell and static assets, keeps the
// few pages that work offline, and shows /~offline for any other page.
import { noSecondLoad, withoutDocuments } from "@corex/core/offline/worker";
import { defaultCache } from "@serwist/turbopack/worker";
import { NetworkOnly, type PrecacheEntry, Serwist, type SerwistGlobalConfig } from "serwist";
import { neverStored } from "../lib/offline-pages";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

/** Requests that always go to the network and are never kept on the device. */
const NEVER_STORED: ((options: { url: URL; sameOrigin: boolean }) => boolean)[] = [
  // Files are served from storage on another origin.
  ({ sameOrigin }) => !sameOrigin,
  // Medical and money pages, downloads, and what patients book (lib/offline-pages.ts).
  ({ url: { pathname } }) => neverStored(pathname),
];

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    noSecondLoad(neverStored),
    ...NEVER_STORED.map((matcher) => ({ matcher, handler: new NetworkOnly() })),
    // Documents at any other address are answered but not kept.
    ...withoutDocuments(defaultCache),
  ],
  fallbacks: {
    entries: [{ url: "/~offline", matcher: ({ request }) => request.destination === "document" }],
  },
});

serwist.addEventListeners();
