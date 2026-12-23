// Phones of people without a sign-in (Loyalty guests, Church members). The phone keeps a
// random secret in a cookie that scripts cannot read; the database stores only its hash.
import { createHash, randomBytes } from "node:crypto";

export function newSecret(): string {
  return randomBytes(32).toString("base64url");
}

export function secretHash(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}
