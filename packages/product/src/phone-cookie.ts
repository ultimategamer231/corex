// The cookie of people without a sign-in: Loyalty guests and Church members. It holds a
// random secret that scripts cannot read; see device-secret.ts.
import { createHmac } from "node:crypto";
import { cookies, headers } from "next/headers";
import { secretHash } from "./device-secret";

/** 400 days is the longest a browser keeps a cookie; renewed while the page is in use. */
export const phoneCookieOptions = () =>
  ({
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 400 * 86_400,
  }) as const;

export function phoneCookie(name: string) {
  const secret = async () => (await cookies()).get(name)?.value ?? null;
  return {
    secret,
    /** What the database knows this phone by, or null when it has no secret. */
    async hash(): Promise<string | null> {
      const value = await secret();
      return value ? secretHash(value) : null;
    },
    /** Only in server actions and route handlers. */
    async remember(value: string): Promise<void> {
      (await cookies()).set(name, value, phoneCookieOptions());
    },
    async forget(): Promise<void> {
      (await cookies()).delete(name);
    },
  };
}

/**
 * Names one internet address, or `who`, for counting tries of `what`. Only this keyed hash
 * is stored, never the address.
 */
export async function limitKey(what: string, who?: string): Promise<string> {
  const forwarded = (await headers()).get("x-forwarded-for");
  const from = who ?? (forwarded?.split(",")[0]?.trim() || "unknown");
  return createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "")
    .update(`${what}:${from}`)
    .digest("hex");
}
