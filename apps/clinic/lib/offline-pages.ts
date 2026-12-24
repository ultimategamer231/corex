// Which pages the service worker may keep on the device (SPEC.md 10.1, CLN-01). Everything else
// is medical, or about money, and always comes from the server: a new page is safe by default.

const KEPT = [
  // The front desk, and one patient there to write vital signs.
  /^\/queue(\/[0-9a-f-]{36})?$/i,
  // Finding and registering a patient, not a patient's record.
  /^\/patients(\/new)?$/,
  // Holds nothing about anybody.
  /^\/~offline$/,
];

/** Scripts, styles, fonts, pictures and the worker itself. */
const isAsset = (pathname: string) =>
  /^\/(_next|serwist)\//.test(pathname) || /\.[a-z0-9]{2,11}$/i.test(pathname);

/** True for a page that must never be stored: the worker asks the server every time. */
export const neverStored = (pathname: string): boolean =>
  !isAsset(pathname) && !KEPT.some((page) => page.test(pathname));
