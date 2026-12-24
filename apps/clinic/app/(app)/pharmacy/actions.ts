"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { isoDate, must, optionalText, requiredText, runAction, uuid } from "@/lib/action";
import { toMinor } from "@/lib/clinic";
import { ADMIN, PHARMACIST, PHARMACY_VIEW } from "@/lib/roles";

const PAGES = ["/pharmacy", "/billing", "/encounters", "/"];

/** A whole number between `min` and `max`, as typed. */
const whole = (message: string, min: number, max: number) =>
  z
    .string({ error: message })
    .trim()
    .regex(/^\d{1,7}$/, message)
    .transform(Number)
    .refine((n) => n >= min && n <= max, message);
const quantity = (max = 10_000) => whole("Enter how many", 1, max);

type Issue = (key: string, message: string) => void;
/** Numbered lines of a form ("medicine_0", "quantity_0"): one row for every number. */
function numbered<T>(
  d: Record<string, unknown>,
  first: string,
  read: (n: string, take: <V>(name: string, schema: z.ZodType<V>) => V | undefined) => T | null,
  issue: Issue,
): T[] {
  const found: T[] = [];
  const pattern = new RegExp(`^${first}_\\d{1,3}$`);
  for (const key of Object.keys(d).filter((k) => pattern.test(k))) {
    const n = key.slice(first.length + 1);
    let wrong = false;
    const row = read(n, (name, schema) => {
      const result = schema.safeParse(d[`${name}_${n}`]);
      if (result.success) return result.data;
      wrong = true;
      issue(`${name}_${n}`, result.error.issues[0]?.message ?? "Check this");
      return undefined;
    });
    if (!wrong && row) found.push(row);
  }
  return found;
}
const blank = (v: unknown) => typeof v !== "string" || v.trim() === "";
const ticked = z
  .string()
  .optional()
  .transform((v) => v === "on");

const medicineSchema = z.object({
  id: uuid().optional(),
  name: requiredText("the medicine and its strength", 120),
  form: requiredText("what one is", 40),
  low_at: whole("Enter a number, or 0", 0, 1_000_000),
  active: z.enum(["yes", "no"]).optional(),
});

export async function saveMedicine(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: PHARMACY_VIEW, schema: medicineSchema, revalidate: PAGES },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("set_medicine", {
          p_name: d.name,
          p_form: d.form,
          p_low_at: d.low_at,
          p_active: d.active !== "no",
          ...(d.id ? { p_id: d.id } : {}),
        }),
      );
      return d.id ? "Saved." : `${d.name} is on the list.`;
    },
  );
}

/** Zero is a price: the medicine costs the patient nothing. */
export async function setMedicinePrice(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: ADMIN,
      schema: z.object({
        id: uuid(),
        price: z
          .string({ error: "Enter the price" })
          .trim()
          .regex(/^\d{1,3}(,?\d{3})*(\.\d{1,2})?$/, "Enter a price like 0.25, or 0"),
        currency: z.enum(["USD", "LRD"], { error: "Choose the currency" }),
      }),
      revalidate: PAGES,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("set_medicine_price", {
          p_id: d.id,
          p_price_minor: toMinor(d.price, d.currency),
          p_currency: d.currency,
        }),
      );
      return "Price saved. What is on a bill keeps its price.";
    },
  );
}

const deliverySchema = z
  .looseObject({ id: uuid(), supplier: optionalText.pipe(z.string().max(120).nullable()) })
  .transform((d, ctx) => {
    const lines = numbered(
      d,
      "medicine",
      (_n, take) => ({
        medicine_id: take("medicine", uuid("a medicine")),
        quantity: take("quantity", quantity(1_000_000)),
        expires_on: take("expires", isoDate("the last day")),
        batch_no: take(
          "batch",
          optionalText.pipe(z.string().max(40, "Use at most 40 characters").nullable()),
        ),
      }),
      (key, message) => ctx.addIssue({ code: "custom", path: [key], message }),
    );
    return { id: d.id, supplier: d.supplier, lines };
  });

export async function addDelivery(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: PHARMACIST, schema: deliverySchema, revalidate: PAGES },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("add_delivery", {
          p_id: d.id,
          p_lines: d.lines,
          ...(d.supplier ? { p_supplier: d.supplier } : {}),
        }),
      );
      return "The delivery is in the stock.";
    },
  );
}

const countSchema = z
  .looseObject({
    id: uuid(),
    reason: optionalText.pipe(z.string().max(300, "Use at most 300 characters").nullable()),
  })
  .transform((d, ctx) => {
    const issue: Issue = (key, message) => ctx.addIssue({ code: "custom", path: [key], message });
    const number = whole("Write what you counted", 0, 1_000_000);
    const lines = numbered(
      d,
      "batch",
      (_n, take) => ({
        batch_id: take("batch", uuid()),
        was: take("was", number),
        counted: take("counted", number),
      }),
      issue,
    );
    if (!d.reason && lines.some((l) => l.was !== l.counted))
      issue("reason", "The number differs. Write why.");
    return { id: d.id, reason: d.reason, lines };
  });

/** A count that differs needs a reason, and the Admin sees it (CLN-26). */
export async function countStock(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: PHARMACIST, schema: countSchema, revalidate: PAGES },
    async (d, { supabase }) => {
      const difference = must(
        await supabase.rpc("count_stock", {
          p_medicine_id: d.id,
          p_lines: d.lines,
          ...(d.reason ? { p_reason: d.reason } : {}),
        }),
      );
      if (!difference) return "Counted. The number is right.";
      return `Counted: ${Math.abs(difference)} ${difference > 0 ? "more" : "fewer"} than before. The Admin sees it.`;
    },
  );
}

const prepareSchema = z.looseObject({ allergies_seen: ticked }).transform((d, ctx) => ({
  allergies_seen: d.allergies_seen,
  lines: numbered(
    d,
    "item",
    (n, take) => {
      const choice = d[`medicine_${n}`];
      // Left for later: the line stays on the list.
      if (choice === "later") return null;
      const item_id = take("item", uuid());
      if (choice === "elsewhere") return { item_id };
      return {
        item_id,
        medicine_id: take("medicine", uuid("what you give")),
        quantity: take("quantity", quantity()),
      };
    },
    (key, message) => ctx.addIssue({ code: "custom", path: [key], message }),
  ),
}));

/** The price goes to the cashier at once, without the name of the medicine (CLN-01). */
export async function prepareMedicines(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: PHARMACIST, schema: prepareSchema, revalidate: PAGES },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("prepare_medicines", {
          p_lines: d.lines,
          p_allergies_seen: d.allergies_seen,
        }),
      );
      return "Saved. What costs money is with the cashier now.";
    },
  );
}

export async function giveMedicines(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: PHARMACIST,
      schema: z.object({ ids: z.union([uuid().transform((v) => [v]), z.array(uuid()).max(50)]) }),
      revalidate: PAGES,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("give_medicines", { p_ids: d.ids }));
      return "Given. The stock is lower now.";
    },
  );
}

export async function undoMedicine(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: PHARMACIST,
      schema: z.object({ id: uuid(), reason: requiredText("why", 300) }),
      revalidate: PAGES,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("undo_medicine", { p_id: d.id, p_reason: d.reason }));
      return "Taken back.";
    },
  );
}

const roundSchema = z
  .looseObject({ id: uuid(), ward_id: uuid("a ward"), allergies_seen: ticked })
  .transform((d, ctx) => ({
    id: d.id,
    ward_id: d.ward_id,
    allergies_seen: d.allergies_seen,
    lines: numbered(
      d,
      "item",
      (n, take) =>
        blank(d[`quantity_${n}`])
          ? null
          : {
              item_id: take("item", uuid()),
              medicine_id: take("medicine", uuid("what you bring")),
              quantity: take("quantity", quantity()),
            },
      (key, message) => ctx.addIssue({ code: "custom", path: [key], message }),
    ),
  }));

/** It leaves the shelf now and goes on the bill of the stay. */
export async function bringToWard(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: PHARMACIST, schema: roundSchema, revalidate: [...PAGES, "/wards"] },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("bring_to_ward", {
          p_id: d.id,
          p_ward_id: d.ward_id,
          p_lines: d.lines,
          p_allergies_seen: d.allergies_seen,
        }),
      );
      return "Brought to the ward, and on the bill of the stay.";
    },
  );
}
