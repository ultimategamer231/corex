// What the website and Corex Admin both need to know about the Business Hub. The database
// (packages/db/admin/migrations/0018_hub.sql) checks the same lists.

export const HUB_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const HUB_FILE_TYPES = { [HUB_XLSX]: "xlsx", "application/pdf": "pdf" } as const;
export const HUB_PICTURE_TYPES = { "image/png": "png", "image/jpeg": "jpg" } as const;
export type HubFileType = keyof typeof HUB_FILE_TYPES;
export type HubPictureType = keyof typeof HUB_PICTURE_TYPES;
export const MAX_HUB_BYTES = 20 * 1024 * 1024;
export const MAX_HUB_PICTURES = 4;

/** How long a storage link lives that a visitor is sent to, in seconds. */
export const HUB_FILE_LINK_SECONDS = 600;
/** A buyer's personal link. */
export const HUB_LINK_DAYS = 7;
export const HUB_LINK_DOWNLOADS = 5;

export const HUB_JOBS = ["susu", "currencies", "fees"] as const;
export type HubJob = (typeof HUB_JOBS)[number];

export const HUB_DEMOS = [
  "demo-college",
  "demo-school",
  "demo-clinic",
  "demo-finance",
  "demo-loyalty",
  "demo-church",
  "demo-hotel",
] as const;

export const HUB_ADDRESS = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * Addresses under /hub that are pages of the website itself. A test on the website checks
 * that every guide and calculator is here, so a file can never hide behind one.
 */
export const HUB_RESERVED_ADDRESSES = [
  "loan-calculator",
  "plan-cost",
  "start-a-susu-business",
  "usd-and-lrd-cashbook",
  "tuition-collection",
  "templates",
  "guides",
  "calculators",
  "handbooks",
  "download",
  "order",
  "picture",
  "preview",
  "search",
];

/** The secret part of a personal or preview link: 32 random bytes as base64url. */
export const HUB_TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** "Multi-currency cashbook" as an address: "multi-currency-cashbook". */
export function hubAddress(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 60)
    .replace(/^-+|-+$/g, "");
}
