// The list a person sees before "Clear everything": what is kept, in their own words.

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
};

export function keptItems({ drafts, documents }: Everything): KeptItem[] {
  const items: KeptItem[] = [];
  if (documents.length > 0) items.push({ label: "Invoices and receipts", count: documents.length });
  for (const [key, name] of Object.entries(draftNames))
    if (key in drafts) items.push({ label: name(drafts[key]), count: 1 });
  const settings = Object.keys(drafts).filter((key) => !(key in draftNames)).length;
  if (settings > 0) items.push({ label: "Your choices, such as colors", count: settings });
  return items;
}
