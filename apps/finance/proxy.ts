import { refreshSession } from "@corex/product/proxy";
import { type NextRequest, NextResponse } from "next/server";
import { LEFT_COOKIE } from "@/lib/books/worker";

/** Private links work without an account: the secret in the address is the key. So do the
 * daily job and the totals of other Corex systems, which have secrets of their own. */
export async function proxy(request: NextRequest) {
  // Somebody signed out without internet, so the session ends with the first request after it.
  if (request.cookies.has(LEFT_COOKIE)) {
    const response = NextResponse.redirect(new URL("/login", request.url), 303);
    for (const { name } of request.cookies.getAll())
      if (name === LEFT_COOKIE || name.startsWith("sb-")) response.cookies.delete(name);
    return response;
  }
  return refreshSession(request, ["/d", "/api/daily", "/api/day-totals"]);
}

// Next.js reads this at build time, so it must be written out here.
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|icon.svg|icon-192.png|icon-512.png|favicon.ico|robots.txt|manifest.webmanifest).*)",
  ],
};
