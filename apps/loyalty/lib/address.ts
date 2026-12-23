import { headers } from "next/headers";

/**
 * This app's own address, for QR codes and links in messages. APP_URL wins, so a code
 * printed for a table always holds the business's address and never the one the owner
 * happened to open.
 */
export async function appAddress(): Promise<string> {
  const fixed = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (fixed) return fixed;
  const head = await headers();
  const host = head.get("x-forwarded-host") ?? head.get("host") ?? "localhost:3010";
  const local = /^(localhost|127\.|10\.|192\.168\.)/.test(host);
  return `${head.get("x-forwarded-proto") ?? (local ? "http" : "https")}://${host}`;
}
