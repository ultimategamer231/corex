// What a device can do without internet, as it travels to the server. Every address answers in
// the words below, so an old version of the app on a device can still send (FIN-38).
import { z } from "zod";

export const WORK_KINDS = [
  "money",
  "count",
  "contact",
  "quote",
  "invoice",
  "payment",
  "bill",
  "hours",
  "stock_count",
] as const;
export type WorkKind = (typeof WORK_KINDS)[number];

/** Every photo travels in pieces, so a cut line only loses the last one. */
export const PHOTO_PIECE = 200_000;

export const sentWork = z.object({
  id: z.uuid(),
  seq: z.number().int().positive(),
  kind: z.enum(WORK_KINDS),
  data: z.record(z.string(), z.unknown()),
  /** By the clock of the device, and how far that was off at its last contact. */
  madeAt: z.iso.datetime(),
  clockOff: z.number().int(),
});
export type SentWork = z.infer<typeof sentWork>;

export const workAnswer = z.object({
  state: z.enum(["booked", "waiting", "gap"]),
  problem: z.string().nullish(),
  expected: z.number().optional(),
});
export type WorkAnswer = z.infer<typeof workAnswer>;

export const photoPiece = z.object({
  photo: z.uuid(),
  work: z.uuid(),
  type: z.enum(["image/jpeg", "image/png", "image/webp", "application/pdf"]),
  parts: z.number().int().min(1).max(40),
  part: z.number().int().min(1).max(40),
});
/** Locked bytes as text. */
const locked = { iv: z.base64(), data: z.base64() };
export const backupWork = sentWork.omit({ data: true }).extend({ user: z.uuid(), ...locked });
export const backupPhoto = photoPiece.extend({ user: z.uuid(), ...locked });
/** What was not sent, in a file. Only the server of this business can open it. */
export const backupFile = z.object({
  app: z.literal("corex-finance"),
  version: z.literal(1),
  device: z.uuid(),
  name: z.string().max(60),
  made: z.iso.datetime(),
  work: z.array(backupWork),
  photos: z.array(backupPhoto),
});
export type BackupFile = z.infer<typeof backupFile>;

export const contactAnswer = z.discriminatedUnion("state", [
  z.object({ state: z.literal("asked"), id: z.uuid(), name: z.string() }),
  z.object({
    state: z.literal("allowed"),
    id: z.uuid(),
    name: z.string(),
    series: z.string(),
    key: z.string().length(64),
    seq: z.number(),
    invoice: z.number(),
    now: z.string(),
    keep_days: z.number(),
    numbers: z.enum(["device", "one"]),
    holds: z.boolean(),
    /** The one series, for the device that holds it: null when it may not give a number now. */
    single: z.number().nullable().optional(),
    listsMark: z.string().optional(),
    lists: z.unknown().optional(),
  }),
]);
export type ContactAnswer = z.infer<typeof contactAnswer>;
