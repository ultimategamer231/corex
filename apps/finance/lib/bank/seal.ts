// Encrypts the access key of a bank (FIN-62). The key to the keys is a setting of the server; without it no
// bank can be connected. A sealed text only opens for the account it was made for. Server only.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

const secret = () => {
  const own = process.env.BANK_KEYS_SECRET ?? "";
  return own.length >= 32 ? own : null;
};
export const canSeal = () => secret() !== null;

function keyFor(account: string): Buffer {
  const own = secret();
  if (!own) throw new Error("BANK_KEYS_SECRET is missing");
  return Buffer.from(hkdfSync("sha256", own, "corex-finance-bank-keys", account, 32));
}

export function seal(text: string, account: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFor(account), iv);
  const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return ["v1", ...[iv, cipher.getAuthTag(), data].map((b) => b.toString("base64url"))].join(".");
}

/** Null when it was changed, belongs to another account, or the setting of the server is another one. */
export function unseal(sealed: string, account: string): string | null {
  const [version, ...parts] = sealed.split(".");
  const [iv, tag, data] = parts.map((p) => Buffer.from(p, "base64url"));
  if (version !== "v1" || iv?.length !== 12 || tag?.length !== 16 || !data) return null;
  try {
    const open = createDecipheriv("aes-256-gcm", keyFor(account), iv).setAuthTag(tag);
    return Buffer.concat([open.update(data), open.final()]).toString("utf8");
  } catch {
    return null;
  }
}
