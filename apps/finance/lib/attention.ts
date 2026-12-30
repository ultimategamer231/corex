// Work of a device that could not be booked (docs/finance-plan.md, F12): what stands in it, and
// what the office can say about it. The rules are in packages/db/finance/migrations/0018_reading.sql.
import { z } from "zod";
import { words } from "@/words";

const amount = z.number().int();
const id = z.uuid();
/** Whatever a device sent. A field that cannot be read is left out, so the rest is still seen. */
const maybe = <T>(schema: z.ZodType<T>) => schema.nullish().catch(null);
export const payloadSchema = z.object({
  kind: maybe(z.enum(["in", "out"])),
  date: maybe(z.iso.date()),
  due: maybe(z.iso.date()),
  until: maybe(z.iso.date()),
  contact: maybe(id),
  name: maybe(z.string()),
  type: maybe(z.enum(["customer", "vendor", "both"])),
  phone: maybe(z.string()),
  email: maybe(z.string()),
  account: maybe(id),
  amount: maybe(amount),
  counted: maybe(amount),
  seen: maybe(amount),
  total: maybe(amount),
  currency: maybe(z.string()),
  number: maybe(z.union([z.string(), z.number()])),
  series: maybe(z.string()),
  finish: maybe(z.boolean()),
  method: maybe(z.enum(["cash", "mobile_money", "bank", "other"])),
  reason: maybe(z.string()),
  reference: maybe(z.string()),
  memo: maybe(z.string()),
  notes: maybe(z.string()),
  uses: maybe(z.array(z.object({ invoice: id, amount }))),
  parts: maybe(z.array(z.object({ account: id, amount }))),
  lines: maybe(
    z.array(
      z.object({
        description: z.string(),
        quantity: z.union([z.string(), z.number()]),
        price: amount,
      }),
    ),
  ),
});
export type Payload = z.infer<typeof payloadSchema>;
export const readPayload = (value: unknown): Payload => payloadSchema.parse(value ?? {});

/** What somebody may tick, by the reason the database gave (attention.test.ts holds its words). */
export const FIXES = {
  renumber:
    /^(The number of this invoice is not one of this device|This device does not hold the invoice numbers any more|Another invoice has this number already)/,
  total: /^The total on the device was another one/,
  sure: /^There is another bill of this supplier with the same amount/,
} as const;
export type Fix = keyof typeof FIXES;
export const fixFor = (problem: string): Fix | null =>
  (Object.keys(FIXES) as Fix[]).find((f) => FIXES[f].test(problem)) ?? null;

/** What the forms call the fields two people can change. */
const LABELS: Record<string, string> = {
  name: words.contacts.name,
  type: words.contacts.kind,
  phone: words.contacts.phone,
  email: words.contacts.email,
  address: words.contacts.address,
  tax_number: words.contacts.taxNumber,
  note: words.contacts.note,
  remind: words.contacts.remind,
  code: words.selling.items.code,
  tax: words.selling.items.tax,
  account: words.selling.items.category,
  price: words.selling.items.price,
  active: words.selling.items.active,
};
export const fieldLabel = (field: string) => LABELS[field];
