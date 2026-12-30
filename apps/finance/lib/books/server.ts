import "server-only";
import { cookies } from "next/headers";

/** The secret of a device that keeps the books. Scripts in the page cannot read it. */
const COOKIE = "corex-books";

/** Keeping the books on a device comes with release 2; until then only a test switches it on. */
export const booksOnDevice = () => process.env.BOOKS_ON_DEVICE === "on";

export const deviceSecret = async () => (await cookies()).get(COOKIE)?.value ?? null;

export async function setDeviceSecret(secret: string) {
  (await cookies()).set(COOKIE, secret, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 400 * 24 * 60 * 60,
  });
}
