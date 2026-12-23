/**
 * Everything a member opens, without a staff sign-in: their page, the code on their card,
 * the paper of a certificate, a link for a new phone and the "stop messages" link. Used by proxy.ts, by the headers in
 * next.config.ts and by the service worker.
 */
export const MEMBER_PATHS = ["/my", "/m", "/c", "/link", "/stop", "/certificate"] as const;

export function isMemberPath(pathname: string): boolean {
  return MEMBER_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
