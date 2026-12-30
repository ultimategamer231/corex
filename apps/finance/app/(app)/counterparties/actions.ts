"use server";

import type { FormState } from "@corex/product/form-state";
import { redirect } from "next/navigation";
import { z } from "zod";
import { must, runAction, uuid } from "@/lib/action";
import { MANAGER, RECORDERS } from "@/lib/roles";
import { words } from "@/words";

const E = words.contacts.errors;
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || null);

const contactSchema = z.object({
  id: uuid(),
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
});

export async function createCounterparty(_p: FormState, formData: FormData): Promise<FormState> {
  let id = "";
  const result = await runAction(
    formData,
    { roles: RECORDERS, schema: contactSchema, revalidate: ["/counterparties"] },
    async (d, { supabase }) => {
      const { error } = await supabase.from("counterparties").insert(d);
      // The same form sent twice is the same person.
      if (error && error.code !== "23505") must({ data: null, error });
      id = d.id;
    },
  );
  if (id && result.status === "success") redirect(`/counterparties/${id}?done=added`);
  return result;
}

export async function updateCounterparty(_p: FormState, formData: FormData): Promise<FormState> {
  let id = "";
  const result = await runAction(
    formData,
    { roles: MANAGER, schema: contactSchema, revalidate: ["/counterparties"] },
    async (d, { supabase }) => {
      must(await supabase.from("counterparties").update(d).eq("id", d.id));
      id = d.id;
    },
  );
  if (id && result.status === "success") redirect(`/counterparties/${id}?done=saved`);
  return result;
}

/** Somebody who is not used any more is not offered in forms; everything written down stays. */
export async function setCounterpartyActive(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: MANAGER,
      schema: z.object({ id: uuid(), active: z.enum(["true", "false"]) }),
      revalidate: ["/counterparties"],
    },
    async ({ id, active }, { supabase }) => {
      must(
        await supabase
          .from("counterparties")
          .update({ active: active === "true" })
          .eq("id", id),
      );
      return words.contacts.saved;
    },
  );
}
