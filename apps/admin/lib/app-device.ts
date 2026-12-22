import { createHash } from "node:crypto";
import { z } from "zod";

// Corex Admin for Android (docs/admin-android-plan.md, block M1): what the app sends
// when it starts, and the rules shared by its routes and Settings.

/** Header the app adds to its own calls, so a page on another site cannot make them. */
export const APP_HEADER = "x-corex-app";
export const APP_HEADER_VALUE = "android";

export const LOCK_AFTER_CHOICES = [
  [0, "Immediately"],
  [1, "1 minute"],
  [5, "5 minutes"],
  [15, "15 minutes"],
] as const;

export const NOTIFICATION_KINDS = [
  ["new_leads", "New website leads", "When the website's quote form saves a new lead."],
  [
    "payments",
    "Payments recorded by others",
    "When someone else on the team records a payment. Never for your own.",
  ],
  ["systems", "Client systems down or back up", "When the 10-minute system check sees a change."],
  [
    "daily_summary",
    "Daily summary at 07:00",
    "How many items need attention, only on days when something does.",
  ],
] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number][0];
export type NotificationPrefs = Record<NotificationKind, boolean>;

/** Defaults for someone who has not chosen yet (decision A5). */
export const DEFAULT_PREFS: NotificationPrefs = {
  new_leads: true,
  payments: true,
  systems: true,
  daily_summary: false,
};

export function prefsFrom(row: Partial<NotificationPrefs> | null | undefined): NotificationPrefs {
  return {
    new_leads: row?.new_leads ?? DEFAULT_PREFS.new_leads,
    payments: row?.payments ?? DEFAULT_PREFS.payments,
    systems: row?.systems ?? DEFAULT_PREFS.systems,
    daily_summary: row?.daily_summary ?? DEFAULT_PREFS.daily_summary,
  };
}

const VERSION = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
export const DEFAULT_MIN_VERSION = "1.0.0";

export const versionSchema = z
  .string({ error: "Enter a version such as 1.0.0" })
  .trim()
  .regex(VERSION, "Enter a version such as 1.0.0");

/** Negative, zero or positive as `a` is older than, the same as or newer than `b`. */
export function compareVersions(a: string, b: string): number {
  const pa = VERSION.exec(a);
  const pb = VERSION.exec(b);
  if (!pa || !pb) throw new Error("Not a version");
  for (let i = 1; i <= 3; i += 1) {
    const diff = Number(pa[i]) - Number(pb[i]);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** The lowest app version the admin still accepts, from Settings → Security. */
export function minVersionFrom(config: unknown): string {
  const c = (config && typeof config === "object" ? config : {}) as Record<string, unknown>;
  const value = c.min_android_version;
  return typeof value === "string" && VERSION.test(value) ? value : DEFAULT_MIN_VERSION;
}

/** What the app sends each time it starts, and once more when Android gives it a token. */
export const registerSchema = z.object({
  // 32 random bytes made by the app on its first start, kept in its private storage.
  installId: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  appVersion: versionSchema,
  name: z.string().trim().min(1).max(60).optional(),
  pushToken: z
    .string()
    .min(20)
    .max(4096)
    .regex(/^[A-Za-z0-9:_-]+$/)
    .optional(),
  // false: Android does not let the app show notifications, so none are sent to it.
  notifications: z.boolean().optional(),
});

/** Only this hash of the app's install secret is stored. */
export function installHash(installId: string): string {
  return createHash("sha256").update(installId, "utf8").digest("hex");
}

export type RegisterError = { status: number; code: string; message: string };

/** HTTP answer for a refusal from register_admin_device. */
export function registerError(error: { code?: string; message: string }): RegisterError {
  switch (error.code) {
    case "28000":
      return { status: 403, code: "needs_code", message: error.message };
    case "55000":
      return { status: 410, code: "removed", message: error.message };
    case "23514":
      return { status: 409, code: "too_many", message: error.message };
    case "22023":
      return { status: 400, code: "name_required", message: error.message };
    case "42501":
      return { status: 403, code: "not_allowed", message: error.message };
    default:
      return { status: 500, code: "failed", message: "The phone could not be saved." };
  }
}

/** True when a request carries the app's header (see APP_HEADER). */
export function fromApp(headers: Headers): boolean {
  return headers.get(APP_HEADER) === APP_HEADER_VALUE;
}
