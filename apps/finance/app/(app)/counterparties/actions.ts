"use server";

import type { FormState } from "@corex/product/form-state";
import { redirect } from "next/navigation";
import { z } from "zod";
import { must, runAction, uuid } from "@/lib/action";
import { changeRecord } from "@/lib/change-record";
import { contactSchema } from "@/lib/contact-schema";
import { MANAGER, RECORDERS } from "@/lib/roles";
import { words } from "@/words";

export async function createCounterparty(_p: FormState, formData: FormData): Promise<FormState> {
  let id = "";
  const result = await runAction(
    formData,
    { roles: RECORDERS, schema: contactSchema, revalidate: ["/counterparties"] },
    async ({ was: _was, ...d }, { supabase }) => {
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
  let page = "";
  const result = await runAction(
    formData,
    { roles: MANAGER, schema: contactSchema, revalidate: ["/counterparties"] },
    async ({ id, was, remind, ...d }, { supabase }) => {
      const now = remind === undefined ? d : { ...d, remind };
      page = `/counterparties/${id}?done=saved${await changeRecord(supabase, "contact", id, was ?? {}, now)}`;
    },
  );
  if (page && result.status === "success") redirect(page);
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
