// Rules shared by the server actions and the forms that also work offline.
import { phoneE164 } from "@corex/core/phone";
import { z } from "zod";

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

/** An hour of the day from a time field. */
export const timeOfDay = z
  .string({ error: "Enter the time" })
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter the time");

/** The keys of a list of labels, for a choice. */
export const keyOf = <K extends string>(labels: Record<K, unknown>) =>
  Object.keys(labels) as [K, ...K[]];

/** Days of the week that are ticked, 0 is Sunday. */
export const dayList = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]).map(Number))
  .pipe(z.array(z.number().int().min(0).max(6)));

/** An hour of the day, or null when the field is empty. */
export const optionalTime = z
  .string()
  .optional()
  .transform((v) => v || null)
  .pipe(z.union([z.null(), timeOfDay]));

export const whole = (label: string, min: number, max: number) =>
  z.coerce
    .number({ error: `Enter ${label}` })
    .int(`Enter ${label}`)
    .min(min, `Enter ${label}, at least ${min}`)
    .max(max, `Enter ${label}, at most ${max}`);

export const idNumber = z
  .string()
  .trim()
  .max(40, "Use at most 40 characters")
  .refine((v) => v === "" || v.length >= 3, "Enter the whole number, or leave it empty")
  .optional();
