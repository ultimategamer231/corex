/**
 * Everything a member opens, without a staff sign-in: their page, the code on their card,
 * the paper of a certificate, a link for a new phone and the "stop messages" link. Used by
 * proxy.ts, by the headers in next.config.ts and by the service worker of the staff pages.
 */
export const MEMBER_PATHS = ["/my", "/m", "/c", "/link", "/stop", "/certificate"] as const;

export function isMemberPath(pathname: string): boolean {
  return MEMBER_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** Holds the secret of a member's phone (lib/my.ts). */
export const MEMBER_COOKIE = "corex_member";
