import { refreshSession } from "@corex/product/proxy";
import { phoneCookieOptions } from "@corex/product/phone-cookie";
import type { NextRequest } from "next/server";
import { MEMBER_COOKIE, MEMBER_PATHS } from "./lib/member-paths";

export async function proxy(request: NextRequest) {
  const response = await refreshSession(request, MEMBER_PATHS);
  // A page that is in use does not run out.
  const secret = request.cookies.get(MEMBER_COOKIE)?.value;
  const path = request.nextUrl.pathname;
  if (secret && request.method === "GET" && (path === "/my" || path.startsWith("/my/")))
    response.cookies.set(MEMBER_COOKIE, secret, phoneCookieOptions());
  return response;
}

// Next.js reads this at build time, so it must be written out here.
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|icon.svg|icon-192.png|icon-512.png|favicon.ico|robots.txt|manifest.webmanifest|my-sw.js|kjv/).*)",
  ],
};
