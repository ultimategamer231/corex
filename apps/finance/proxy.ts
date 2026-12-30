import { refreshSession } from "@corex/product/proxy";
import type { NextRequest } from "next/server";

/** Private links work without an account: the secret in the address is the key. So do the
 * daily job and the totals of other Corex systems, which have secrets of their own. */
export async function proxy(request: NextRequest) {
  return refreshSession(request, ["/d", "/api/daily", "/api/day-totals"]);
}

// Next.js reads this at build time, so it must be written out here.
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|icon.svg|icon-192.png|icon-512.png|favicon.ico|robots.txt|manifest.webmanifest).*)",
  ],
};
