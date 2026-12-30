// What a device can do without internet, as it travels to the server (receive_device_work).
import { z } from "zod";

const amount = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const day = z.iso.date();

export const moneyWork = z.object({
  kind: z.enum(["in", "out"]),
  date: day,
  account: z.uuid(),
  amount,
  parts: z
    .array(z.object({ account: z.uuid(), amount }))
    .min(1)
    .max(50),
  memo: z.string().max(500).optional(),
});
export const invoiceWork = z.object({
  contact: z.uuid(),
  currency: z.string().length(3),
  date: day,
  number: z.number().int().positive(),
  lines: z
    .array(
      z.object({ description: z.string().min(1).max(500), quantity: z.string(), price: amount }),
    )
    .min(1)
    .max(200),
});
export const workSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("money"), data: moneyWork }),
  z.object({ kind: z.literal("invoice"), data: invoiceWork }),
]);
export const sentSchema = z.intersection(
  z.object({
    seq: z.number().int().positive(),
    madeAt: z.iso.datetime(),
    sentAt: z.iso.datetime(),
  }),
  workSchema,
);
export type Work = z.infer<typeof workSchema>;
/** The name in the outbox of the device. */
export const WORK_TABLE = "books";
