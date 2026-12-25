// Which pages the service worker may keep on the device (docs/hotel-plan.md, HOT-22).
// Everything else is about guests or money and always comes from the server: a new page is
// safe by default.

const KEPT = [
  // Holds nothing about anybody.
  /^\/~offline$/,
];

/** Scripts, styles, fonts, pictures and the worker itself. */
const isAsset = (pathname: string) =>
  /^\/(_next|serwist)\//.test(pathname) || /\.[a-z0-9]{2,11}$/i.test(pathname);

/** True for a page that must never be stored: the worker asks the server every time. */
export const neverStored = (pathname: string): boolean =>
  !isAsset(pathname) && !KEPT.some((page) => page.test(pathname));
