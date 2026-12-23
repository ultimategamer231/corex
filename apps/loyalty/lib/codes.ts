// Reading what a staff member typed or scanned. A guest's QR code holds the address of the
// "Add a stamp" page with the code, so the phone's own camera app works as well.
import { phoneE164 } from "@corex/core/phone";

const CODE = /^([A-Z]{2})-?([A-Z0-9]{4,6})$/;

/** "mk7k24" and "MK-7K24" are the same code; null when it is not one. */
export function guestCode(text: string): string | null {
  const match = CODE.exec(text.trim().toUpperCase().replace(/\s+/g, ""));
  // Two letters and digits only could be a code; digits alone are a phone number.
  return match ? `${match[1]}-${match[2]}` : null;
}

/** A code or a full phone number, the way the database stores them. */
export function lookupText(text: string): string | null {
  return guestCode(text) ?? phoneE164(text);
}

export type Scan = { type: "guest"; code: string } | { type: "place" } | { type: "other" };

/** What a scanned QR code is: a guest's or reward's code, a table's address, or neither. */
export function readScan(text: string): Scan {
  const plain = guestCode(text);
  if (plain) return { type: "guest", code: plain };
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { type: "other" };
  }
  const code = url.pathname === "/stamp" ? guestCode(url.searchParams.get("code") ?? "") : null;
  if (code) return { type: "guest", code };
  return /^\/[tr]\//.test(url.pathname) ? { type: "place" } : { type: "other" };
}
