import type { NextRequest } from "next/server";
import { auth } from "@/lib/sign-in";

export async function GET(request: NextRequest) {
  return auth.authCallback(request);
}
