// The list a person sees before "Clear everything": what is kept, in their own words.

import { cvLookList, type CvStep, cvStepList, cvSteps, lookOrder } from "@/content/cv-steps";
import { type QrKind, qrKinds } from "@/content/qr";
import type { ToolId } from "@/content/tools";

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

export type OpenWork = { tool: ToolId; path: string; title: string; text: string };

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

function openQr(qr: unknown): OpenWork[] {
  const kind = text(qr, "kind");
  if (!Object.hasOwn(qrBox, kind)) return [];
  const shown = text(qr, qrBox[kind as QrKind]);
  return shown
    ? [{ tool: "qr", path: "/qr", title: `QR code: ${qrKinds[kind as QrKind].name}`, text: shown }]
    : [];
}

const field = (value: unknown, name: string): unknown =>
  typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)[name]
    : undefined;

/** An invoice or a receipt that is not in the list yet. */
function openPaper(kind: "invoice" | "receipt", draft: unknown): OpenWork[] {
  const content = field(draft, "content");
  if (text(draft, "id") || content === undefined) return [];
  const items = field(content, "items");
  const first: unknown = Array.isArray(items) ? items[0] : undefined;
  const shown = text(content, kind === "invoice" ? "customer" : "from") || text(first, "name");
  if (!shown) return [];
  const name = kind === "invoice" ? "Invoice" : "Receipt";
  return [
    {
      tool: "invoices",
      path: `/invoices#${kind}`,
      title: `${name} ${text(content, "number")}`.trim(),
      text: shown,
    },
  ];
}

/** Any words at all, however deep they lie. */
const hasWords = (value: unknown): boolean =>
  typeof value === "string"
    ? value.trim() !== ""
    : typeof value === "object" && value !== null && Object.values(value).some(hasWords);

/** A CV belongs to the person; it stays in sight when it is finished too. */
function openCv(cv: unknown): OpenWork[] {
  if (typeof cv !== "object" || cv === null) return [];
  // The step, the order and the colors alone are not a CV.
  const words = Object.entries(cv).filter(
    ([key]) => !["at", "order", "hidden", "style"].includes(key),
  );
  if (!words.some(([, value]) => hasWords(value))) return [];
  const name = text(cv, "name");
  const at = text(cv, "at") as CvStep;
  const [order, style] = [field(cv, "order"), field(cv, "style")];
  const look = cvLookList.find((one) => one === text(style, "look")) ?? "simple";
  const step = ["details", ...(Array.isArray(order) ? order : lookOrder(look))].indexOf(at);
  return [
    {
      tool: "cv",
      path: "/cv",
      title: name ? `CV of ${name}` : "Your CV",
      text:
        step < 0 ? "Ready to download" : `Step ${step + 1} of ${cvStepList.length}: ${cvSteps[at]}`,
    },
  ];
}

/** Work to go on with, for the front page. Empty forms are left out. */
export function openWork({ drafts, documents }: Everything): OpenWork[] {
  const saved: OpenWork[] = documents.length
    ? [
        {
          tool: "invoices",
          path: "/invoices#list",
          title: "Your invoices and receipts",
          text: `${documents.length} saved`,
        },
      ]
    : [];
  return [
    ...openPaper("invoice", drafts.invoice),
    ...openPaper("receipt", drafts.receipt),
    ...saved,
    ...openCv(drafts.cv),
    ...openQr(drafts.qr),
  ];
}
