/// <reference lib="webworker" />
// Service worker (SPEC.md 10.2): caches the app shell and static assets, keeps the
// pages last opened online for use offline, and shows /~offline for any other page.
import { withoutDocuments } from "@corex/core/offline/worker";
import { defaultCache } from "@serwist/turbopack/worker";
import {
  NetworkFirst,
  NetworkOnly,
  type PrecacheEntry,
  Serwist,
  type SerwistGlobalConfig,
} from "serwist";
import { isMemberPath } from "../lib/member-paths";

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
  // A member's page is always the current one, and belongs to the member.
  ({ url: { pathname } }) => isMemberPath(pathname),
  // The Bible page keeps the books itself (lib/bible-text.ts).
  ({ url: { pathname } }) => pathname.startsWith("/kjv/"),
];

/** One copy of the Bible page for every passage: the address only says what to open. */
const biblePage = new NetworkFirst({
  cacheName: "bible-page",
  networkTimeoutSeconds: 10,
  matchOptions: { ignoreVary: true },
  plugins: [
    {
      cacheKeyWillBeUsed: ({ request }) => Promise.resolve(new URL("/bible", request.url).href),
      // Somebody who was signed out is sent to another page: that is not the Bible.
      cacheWillUpdate: ({ response }) =>
        Promise.resolve(response.status === 200 && !response.redirected ? response : null),
    },
  ],
});

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    ...NEVER_STORED.map((matcher) => ({ matcher, handler: new NetworkOnly() })),
    {
      matcher: ({ request, url }) => request.mode === "navigate" && url.pathname === "/bible",
      handler: biblePage,
    },
    // Documents at any other address are answered but not kept.
    ...withoutDocuments(defaultCache),
  ],
  fallbacks: {
    entries: [{ url: "/~offline", matcher: ({ request }) => request.destination === "document" }],
  },
});

serwist.addEventListeners();
