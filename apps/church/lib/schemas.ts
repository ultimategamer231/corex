// Rules shared by the server actions and the forms that also work offline.
import { phoneE164 } from "@corex/core/phone";
import { z } from "zod";
import { tidyName } from "./names";

export const checkbox = z
  .string()
  .optional()
  .transform((v) => v === "on" || v === "true");

/** A phone number, or null when the field is empty. */
export const optionalPhone = z
  .string()
  .optional()
  .transform((v, ctx) => {
    if (!v?.trim()) return null;
    const phone = phoneE164(v);
    if (phone) return phone;
    ctx.addIssue({ code: "custom", message: "Enter a phone number, for example 0770 001 234" });
    return z.NEVER;
  });

/** One or several checked values of the same name. */
export const uuidList = z
  .union([z.uuid(), z.array(z.uuid())])
  .optional()
  .transform((v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]));

/** A date, or null when the field is empty. */
export const optionalDate = (label: string) =>
  z
    .string()
    .optional()
    .transform((v) => v || null)
    .pipe(
      z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, `Enter ${label}`)
        .nullable(),
    );

/** One check-in, saved on the usher's phone first (docs/church-plan.md, CHU-02). */
export const checkInSchema = z.object({
  service: z.uuid(),
  member: z.uuid(),
  at: z.iso.datetime(),
  method: z.enum(["scan", "name"]),
});

export const guestSchema = z.object({
  id: z.uuid(),
  service: z.uuid(),
  at: z.iso.datetime(),
  name: z
    .string()
    .trim()
    .min(1, "Enter the name")
    .max(120, "Use at most 120 characters")
    .transform(tidyName),
  phone: optionalPhone,
  invited_by: z.string().trim().max(120, "Use at most 120 characters").optional(),
  invited_by_member: z.uuid().optional(),
  visit: checkbox,
  prayer: checkbox,
  membership: checkbox,
});

/** An hour of the day from a time field. */
export const timeOfDay = z
  .string({ error: "Enter the time" })
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter the time");

/** The keys of a list of labels, for a choice. */
export const keyOf = <K extends string>(labels: Record<K, unknown>) =>
  Object.keys(labels) as [K, ...K[]];
