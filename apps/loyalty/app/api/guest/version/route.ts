import { NextResponse } from "next/server";
import { cardVersion } from "@/lib/guest";

/** An open guest page asks this every few seconds, and reloads its card when it changed. */
export async function GET(): Promise<NextResponse> {
  return NextResponse.json(
    { version: await cardVersion() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
