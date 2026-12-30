/// <reference lib="webworker" />
// Service worker (SPEC.md 10.2): caches the app shell and static assets, keeps the
// pages last opened online for use offline, and shows /~offline for any other page.
import { withoutDocuments } from "@corex/core/offline/worker";
import { defaultCache } from "@serwist/turbopack/worker";
import { NetworkOnly, type PrecacheEntry, Serwist, type SerwistGlobalConfig } from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

/** Requests that always go to the network and are never kept on the device. */
const NEVER_STORED: ((options: { url: URL; sameOrigin: boolean }) => boolean)[] = [
  // PDFs and exports carry personal data; files are served from storage on another origin.
  ({ url: { pathname } }) => pathname.endsWith("/pdf") || pathname.endsWith("/export"),
  ({ sameOrigin }) => !sameOrigin,
  // A private link shows a document to whoever has its address, so no copy stays behind.
  ({ url: { pathname } }) => pathname.startsWith("/d/"),
  // Without internet the books on this device answer there, never an old picture of the page.
  ({ url: { pathname } }) => pathname === "/device",
];

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    ...NEVER_STORED.map((matcher) => ({ matcher, handler: new NetworkOnly() })),
    // Documents at any other address are answered but not kept.
    ...withoutDocuments(defaultCache),
  ],
  fallbacks: {
    entries: [{ url: "/~offline", matcher: ({ request }) => request.destination === "document" }],
  },
});

serwist.addEventListeners();
