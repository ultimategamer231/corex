/**
 * Everything a guest opens, without a staff sign-in: the table's QR code, an invitation,
 * the card, a link for a new phone and the "stop messages" link. Used by proxy.ts, by the
 * headers in next.config.ts and by the service worker.
 */
export const GUEST_PATHS = ["/t", "/r", "/me", "/link", "/stop", "/api/guest"] as const;

export function isGuestPath(pathname: string): boolean {
  return GUEST_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
