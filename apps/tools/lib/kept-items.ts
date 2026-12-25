// The list a person sees before "Clear everything": what is kept, in their own words.

import { type QrKind, qrKinds } from "@/content/qr";

export type KeptItem = { label: string; count: number };

type Everything = { drafts: Record<string, unknown>; documents: unknown[] };

const text = (value: unknown, field: string): string => {
  if (typeof value !== "object" || value === null) return "";
  const found = (value as Record<string, unknown>)[field];
  return typeof found === "string" ? found.trim() : "";
};

/** Names of drafts, in the order of the list. A draft without a line here is a setting. */
const draftNames: Record<string, (value: unknown) => string> = {
  business: () => "Your business details and logo",
  cv: (value) => (text(value, "name") ? `CV of ${text(value, "name")}` : "The CV you are writing"),
  invoice: () => "The invoice you are making",
  receipt: () => "The receipt you are making",
  qr: () => "The QR code you are making",
  account: () => "Your sign-in",
};

export function keptItems({ drafts, documents }: Everything): KeptItem[] {
  const items: KeptItem[] = [];
  if (documents.length > 0) items.push({ label: "Invoices and receipts", count: documents.length });
  for (const [key, name] of Object.entries(draftNames))
    if (key in drafts) items.push({ label: name(drafts[key]), count: 1 });
  // "joining" is a sign-in that is not finished; it goes too, but it is nothing to count.
  const settings = Object.keys(drafts).filter(
    (key) => !(key in draftNames) && key !== "joining",
  ).length;
  if (settings > 0) items.push({ label: "Your choices, such as colors", count: settings });
  return items;
}

export type OpenWork = { path: string; title: string; text: string };

/** The box that says most about a QR code. The password of a Wi-Fi is never shown. */
const qrBox: Record<QrKind, string> = {
  website: "url",
  whatsapp: "number",
  call: "number",
  text: "text",
  wifi: "wifiName",
  contact: "name",
  email: "email",
};

/** Work that was begun, for "Go on where you stopped". Empty forms are left out. */
export function openWork({ drafts }: Everything): OpenWork[] {
  const kind = text(drafts.qr, "kind");
  if (!Object.hasOwn(qrBox, kind)) return [];
  const shown = text(drafts.qr, qrBox[kind as QrKind]);
  return shown
    ? [{ path: "/qr", title: `QR code: ${qrKinds[kind as QrKind].name}`, text: shown }]
    : [];
}
