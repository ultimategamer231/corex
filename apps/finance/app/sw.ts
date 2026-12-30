/// <reference lib="webworker" />
// Service worker (SPEC.md 10.2): caches the app shell and static assets, keeps the
// pages last opened online for use offline, and shows /~offline for any other page. On a device
// that keeps the books (lib/books) no page is kept: without internet /~offline answers at every
// address, with the copy that only its person can open (FIN-40).
import { withoutDocuments } from "@corex/core/offline/worker";
import { defaultCache } from "@serwist/turbopack/worker";
import {
  NetworkOnly,
  type PrecacheEntry,
  type RouteHandlerCallbackOptions,
  Serwist,
  type SerwistGlobalConfig,
  type SerwistPlugin,
  Strategy,
} from "serwist";
import { KEY_ASK, KEY_FOR, KEY_GIVE, MARK, PAGE_CACHES } from "../lib/books/worker";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

type Match = (options: { url: URL; sameOrigin: boolean }) => boolean;
/** Requests that always go to the network and are never kept on the device. */
const NEVER_STORED: Match[] = [
  // PDFs and exports carry personal data; files are served from storage on another origin.
  ({ url: { pathname } }) => pathname.endsWith("/pdf") || pathname.endsWith("/export"),
  ({ sameOrigin }) => !sameOrigin,
  // A private link shows a document to whoever has its address, so no copy stays behind.
  ({ url: { pathname } }) => pathname.startsWith("/d/"),
  // This page shows what is on the device, never an old picture of it.
  ({ url: { pathname } }) => pathname === "/device",
];

const isDevice = () => caches.has(MARK);
/** On a device the caches of pages stay empty, and nothing comes out of them. */
const notOnDevice: SerwistPlugin = {
  cacheWillUpdate: async ({ response }) => ((await isDevice()) ? null : response),
  cachedResponseWillBeUsed: async ({ cachedResponse }) =>
    (await isDevice()) ? null : cachedResponse,
};
const caching = withoutDocuments(defaultCache);
const pages: Strategy[] = [];
for (const { handler } of caching)
  if (handler instanceof Strategy && PAGE_CACHES.includes(handler.cacheName)) {
    handler.plugins.push(notOnDevice);
    pages.push(handler);
  }
const kept = pages.find((p) => p.cacheName === "others");

// A connection that says it is there and does nothing: after 15 seconds the device goes on
// without it.
const live = new NetworkOnly({ networkTimeoutSeconds: 15 });
/** A document may take longer to make. */
const patient = new NetworkOnly();
async function openPage(options: RouteHandlerCallbackOptions): Promise<Response> {
  const { request, event, url } = options;
  const never = NEVER_STORED.some((rule) => rule({ url, sameOrigin: true }));
  const strategy =
    never && url.pathname !== "/device"
      ? patient
      : never || (await isDevice()) || !kept
        ? live
        : kept;
  try {
    return await strategy.handle({ request, event });
  } catch (error) {
    const offline = await serwist.matchPrecache("/~offline");
    if (offline) return offline;
    throw error;
  }
}

const serwist: Serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  // The scripts and the empty offline page hold nothing about anybody. In a cache with such a
  // name (KEPT_CACHE in packages/core) they stay when somebody signs out.
  precacheOptions: { cacheName: "corex-keep-finance" },
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    {
      matcher: ({ request, sameOrigin }) => sameOrigin && request.destination === "document",
      handler: openPage,
    },
    ...NEVER_STORED.map((matcher) => ({ matcher, handler: new NetworkOnly() })),
    // Documents at any other address are answered but not kept.
    ...caching,
  ],
});

serwist.addEventListeners();

// The key of the copy goes from one page to the next, and is never written down here.
type Key = { user: string; raw: Uint8Array };
let key: Key | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
self.addEventListener("message", (event) => {
  const data = event.data as { type?: string } & Partial<Key>;
  if (data?.type === KEY_GIVE && data.user && data.raw) {
    key = { user: data.user, raw: data.raw };
    clearTimeout(timer);
    timer = setTimeout(() => {
      key = null;
    }, KEY_FOR);
  }
  if (data?.type === KEY_ASK) {
    event.ports[0]?.postMessage(key);
    key = null;
  }
});
