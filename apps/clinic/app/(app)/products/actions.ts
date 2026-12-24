"use server";

import type { FormState } from "@corex/product/form-state";
import { uuid } from "@corex/product/fields";
import { redirect } from "next/navigation";
import { z } from "zod";
import { must, runAction } from "@/lib/action";
import { BILLING } from "@/lib/roles";

const PAGES = ["/products", "/billing", "/patients", "/"];
const LINE = /^product_\d{1,2}$/;

const saleSchema = z.looseObject({ patient_id: uuid("the patient") }).transform((d, ctx) => {
  const items: { service_id: string; quantity: number }[] = [];
  for (const key of Object.keys(d).filter((k) => LINE.test(k))) {
    const id = z.uuid().safeParse(d[key]);
    const quantityKey = key.replace("product", "quantity");
    const quantity = z.coerce.number().int().min(1).max(999).safeParse(d[quantityKey]);
    if (!id.success) ctx.addIssue({ code: "custom", path: [key], message: "Choose a product" });
    if (!quantity.success)
      ctx.addIssue({ code: "custom", path: [quantityKey], message: "1 to 999" });
    if (id.success && quantity.success)
      items.push({ service_id: id.data, quantity: quantity.data });
  }
  return { patient_id: d.patient_id, items };
});

/** A sale at the desk goes on its own bill, ready to be paid. */
export async function sellProducts(_p: FormState, formData: FormData): Promise<FormState> {
  let bill = "";
  const result = await runAction(
    formData,
    { roles: BILLING, schema: saleSchema, revalidate: PAGES },
    async (d, { supabase }) => {
      bill = must(
        await supabase.rpc("sell_products", { p_patient_id: d.patient_id, p_items: d.items }),
      );
    },
  );
  if (bill && result.status === "success") redirect(`/billing/${bill}`);
  return result;
}

const givenSchema = z.object({ id: uuid(), done: z.enum(["true", "false"]) });

export async function setGiven(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: BILLING, schema: givenSchema, revalidate: PAGES },
    async (d, { supabase }) => {
      must(await supabase.rpc("set_charge_done", { p_charge_id: d.id, p_done: d.done === "true" }));
    },
  );
}
