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
