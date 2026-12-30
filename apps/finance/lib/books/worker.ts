// What the pages and the service worker (app/sw.ts) say to each other about the books.

/** While this cache is there, this browser is a device: no page of the server is kept on it. */
export const MARK = "corex-keep-books";
/** Where the pages of the server are kept on any other browser. */
export const PAGE_CACHES = [
  "pages-rsc-prefetch",
  "pages-rsc",
  "pages",
  "others",
  "apis",
  "next-data",
];
/** A page that closes gives its key, and the next one asks for it. */
export const KEY_GIVE = "books-key";
export const KEY_ASK = "books-key-please";
/** Set by signing out without internet (proxy.ts). */
export const LEFT_COOKIE = "finance-left";
/** So long the worker remembers it, in its memory only. */
export const KEY_FOR = 60_000;
