import { refreshSession } from "@corex/product/proxy";
import type { NextRequest } from "next/server";
import { GUEST_PATHS } from "./lib/guest-paths";

/** The daily text messages check their own secret. */
const OPEN = [...GUEST_PATHS, "/api/texts"];

export async function proxy(request: NextRequest) {
  return refreshSession(request, OPEN);
}

// Next.js reads this at build time, so it must be written out here.
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|icon.svg|icon-192.png|icon-512.png|favicon.ico|robots.txt|staff.webmanifest|card.webmanifest).*)",
  ],
};
