/**
 * What patients open without a sign-in: the booking pages. Used by proxy.ts, by the headers in
 * next.config.ts and by the service worker.
 */
export const BOOKING_PATHS = ["/book"] as const;

export function isBookingPath(pathname: string): boolean {
  return BOOKING_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
