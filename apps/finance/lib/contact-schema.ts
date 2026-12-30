// What the form of a customer or supplier sends.
import { z } from "zod";
import { words } from "@/words";
import { wasField } from "./sale-schema";

const E = words.contacts.errors;
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || null);

export const contactSchema = z.object({
  id: z.uuid(),
  name: z.string({ error: E.name }).trim().min(1, E.name).max(120),
  type: z.enum(["customer", "vendor", "both"], { error: E.kind }),
  phone: text(60),
  email: text(200).refine((v) => v === null || z.email().safeParse(v).success, E.email),
  address: text(300),
  tax_number: text(60),
  note: text(1000),
  /** Asked only for a customer who is here already; without it nothing changes. */
  remind: z
    .enum(["yes", "no"])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "yes")),
  was: wasField,
});
