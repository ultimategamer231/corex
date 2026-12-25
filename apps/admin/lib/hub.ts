// The Business Hub in Corex Admin (docs/SPEC-ADMIN.md 8.3): what a tool and an order need.
// Shared by pages, forms and server actions; keep free of server-only imports.
import {
  HUB_ADDRESS,
  HUB_DEMOS,
  HUB_FILE_TYPES,
  HUB_JOBS,
  HUB_LINK_DAYS,
  HUB_LINK_DOWNLOADS,
  HUB_PICTURE_TYPES,
  HUB_RESERVED_ADDRESSES,
  type HubJob,
  MAX_HUB_BYTES,
} from "@corex/core/hub";
import { formatMoney, MoneyError, parseMajor } from "@corex/core/money";
import { phoneE164, whatsappNumber } from "@corex/core/phone";
import { z } from "zod";
import { isoDate, requiredText, uuid } from "./fields";

export const HUB_TYPE_LABELS = { template: "Template", handbook: "Handbook" } as const;
export type HubToolType = keyof typeof HUB_TYPE_LABELS;

export const HUB_STATUS_LABELS = {
  draft: "Draft",
  published: "Published",
  hidden: "Hidden",
} as const;
export type HubStatus = keyof typeof HUB_STATUS_LABELS;

/** The three groups on the hub's front page. */
export const HUB_JOB_LABELS: Record<HubJob, string> = {
  susu: "Susu money",
  currencies: "US and Liberian dollars",
  fees: "School fees",
};

export const HUB_DEMO_LABELS: Record<(typeof HUB_DEMOS)[number], string> = {
  "demo-college": "College",
  "demo-school": "High School",
  "demo-clinic": "Hospital & Clinic",
  "demo-finance": "Financial Management",
  "demo-loyalty": "Customer Loyalty",
  "demo-church": "Church Management",
  "demo-hotel": "Hotel & Guesthouse Management",
};

export const PAID_WITH = {
  orange_money: "Orange Money",
  mtn_momo: "MTN Mobile Money",
  bank: "Bank transfer",
  cash: "Cash",
  other: "Another way",
} as const;

/** "Free" or "US$9.00". */
export function hubPrice(cents: number): string {
  return cents === 0 ? "Free" : hubAmount(cents);
}

export function hubAmount(cents: number): string {
  return formatMoney({ amountMinor: BigInt(cents), currency: "USD" });
}

/** 900 as "9.00", for an input. */
export function centsInput(cents: number): string {
  return (cents / 100).toFixed(2);
}

/** The website's address, without a slash at the end. */
export function websiteUrl(rootDomain = process.env.NEXT_PUBLIC_ROOT_DOMAIN): string {
  return `https://${rootDomain?.trim() || "corexlr.com"}`;
}

const dollars = (label: string, min: number) =>
  z.string({ error: `Enter ${label}` }).transform((text, context) => {
    try {
      const cents = Number(parseMajor(text, "USD").amountMinor);
      if (cents >= min && cents <= 100_000) return cents;
    } catch (error) {
      if (!(error instanceof MoneyError)) throw error;
    }
    context.addIssue({
      code: "custom",
      message: `Enter ${label} between ${centsInput(min)} and 1,000.00`,
    });
    return z.NEVER;
  });

const optionOf = <T extends readonly [string, ...string[]]>(values: T) =>
  z
    .enum(values)
    .or(z.literal("").transform(() => null))
    .nullish()
    .transform((v) => v ?? null);

export const newToolSchema = z.object({
  title: requiredText("a title", 80).pipe(z.string().min(3, "Use at least 3 letters")),
  type: z.enum(["template", "handbook"], { error: "Choose a type" }),
});

export const toolSchema = z.object({
  toolId: uuid("a tool"),
  title: newToolSchema.shape.title,
  type: newToolSchema.shape.type,
  // Missing once the tool was published: the address is fixed then.
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, "Use at least 3 letters")
    .max(60, "Use at most 60 letters")
    .regex(HUB_ADDRESS, "Use small letters, numbers and single hyphens, for example susu-tracker")
    .refine(
      (slug) => !HUB_RESERVED_ADDRESSES.includes(slug),
      "The website already uses this address",
    )
    .optional(),
  line: z.string().trim().max(120, "Use at most 120 characters").default(""),
  description: z.string().trim().max(1000, "Use at most 1,000 characters").default(""),
  inside: z
    .string()
    .default("")
    .transform((text) =>
      text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean),
    )
    .refine((lines) => lines.length <= 10, "Use at most 10 lines")
    .refine((lines) => lines.every((l) => l.length <= 120), "Use at most 120 characters on a line"),
  words: z.string().trim().max(200, "Use at most 200 characters").default(""),
  job: optionOf(HUB_JOBS),
  demo: optionOf(HUB_DEMOS),
  price: dollars("a price", 0),
  position: z.coerce
    .number({ error: "Enter a number from 1 to 999" })
    .int("Enter a whole number")
    .min(1, "Enter a number from 1 to 999")
    .max(999, "Enter a number from 1 to 999"),
});

export type MissingInput = {
  line: string;
  description: string;
  hasFile: boolean;
  hasPicture: boolean;
};

/** What a tool still needs before it can be published; the database has the same list. */
export function missingForPublishing(tool: MissingInput): string[] {
  return [
    tool.line.trim() ? "" : "one line",
    tool.description.trim() ? "" : "a description",
    tool.hasFile ? "" : "a file",
    tool.hasPicture ? "" : "a picture",
  ].filter(Boolean);
}

const uploadSize = z.coerce
  .number()
  .int()
  .min(1, "The file is empty")
  .max(MAX_HUB_BYTES, "Use a file of at most 20 MB");

export const fileStartSchema = z.object({
  toolId: uuid("a tool"),
  size: uploadSize,
  type: z.enum(Object.keys(HUB_FILE_TYPES) as [keyof typeof HUB_FILE_TYPES], {
    error: "Upload an Excel workbook (.xlsx) or a PDF",
  }),
  note: z.string().trim().max(300, "Use at most 300 characters").default(""),
});

export const pictureStartSchema = z.object({
  toolId: uuid("a tool"),
  size: uploadSize,
  type: z.enum(Object.keys(HUB_PICTURE_TYPES) as [keyof typeof HUB_PICTURE_TYPES], {
    error: "Upload a PNG or JPG picture",
  }),
  name: requiredText("the name of the sheet", 40),
  alt: requiredText("a description", 250).pipe(
    z.string().min(5, "Describe what the picture shows"),
  ),
});

const phone = z.string({ error: "Enter a WhatsApp number" }).transform((text, context) => {
  const e164 = phoneE164(text);
  if (e164 && /^\+\d{8,15}$/.test(e164)) return e164;
  context.addIssue({
    code: "custom",
    message: "Enter a WhatsApp number, for example 0770 000 012",
  });
  return z.NEVER;
});

const buyerName = requiredText("the buyer's name", 100).pipe(
  z.string().min(2, "Enter the buyer's name"),
);

export const orderSchema = z.object({
  toolId: uuid("a tool"),
  buyerName,
  buyerPhone: phone,
  paidWith: z.enum(Object.keys(PAID_WITH) as [keyof typeof PAID_WITH], {
    error: "Choose how it was paid",
  }),
  reference: requiredText("the payment reference", 80).refine(
    (text) => text.replace(/[^A-Za-z0-9]/g, "").length >= 3,
    "Enter the payment reference",
  ),
  price: dollars("an amount", 1),
  paidOn: isoDate("the date"),
  seen: z.literal("yes", { error: "Check your account first, then tick this" }),
});

export const buyerSchema = z.object({ orderId: uuid("an order"), buyerName, buyerPhone: phone });

export const refundSchema = z.object({
  orderId: uuid("an order"),
  reason: requiredText("the reason", 300).pipe(z.string().min(3, "Enter the reason")),
});

export type LinkMessage = {
  buyerName: string;
  number: string;
  title: string;
  cents: number;
  link: string;
  /** Written when the buyer already had an older version. */
  corrected?: boolean;
};

/** The message that goes with a personal link. */
export function linkMessage(order: LinkMessage): string {
  const name = order.buyerName.trim().split(/\s+/)[0] ?? order.buyerName;
  const start = order.corrected
    ? `Hello ${name}, we corrected ${order.title}, which you bought from Corex (order ${order.number}, ${hubAmount(order.cents)}). The new version is free for you.`
    : `Hello ${name}, thank you for your order ${order.number} from Corex: ${order.title}, ${hubAmount(order.cents)}.`;
  return `${start} Open this link and press Download: ${order.link} It works for ${HUB_LINK_DAYS} days and ${HUB_LINK_DOWNLOADS} downloads. Please keep it to yourself. If the file is broken or not the right one, tell us within 7 days.`;
}

/** The chat with the buyer, with the message typed in. */
export function buyerChat(phoneNumber: string, message: string): string {
  return `https://wa.me/${whatsappNumber(phoneNumber) ?? ""}?text=${encodeURIComponent(message)}`;
}

/** What to say about an order's personal link. */
export function linkText(
  link: { expires_at: string; downloads: number } | null,
  now = new Date(),
): { works: boolean; text: string } {
  if (!link) return { works: false, text: "No link" };
  if (new Date(link.expires_at) <= now) return { works: false, text: "The link has ended" };
  if (link.downloads >= HUB_LINK_DOWNLOADS)
    return { works: false, text: `All ${HUB_LINK_DOWNLOADS} downloads are used` };
  return { works: true, text: `${link.downloads} of ${HUB_LINK_DOWNLOADS} downloads used` };
}
