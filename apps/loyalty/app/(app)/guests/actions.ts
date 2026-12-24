"use server";

import type { FormState } from "@corex/product/form-state";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ActionError, dbMessage, runAction, uuid } from "@/lib/action";
import { MANAGER } from "@/lib/roles";
import { personSchema } from "@/lib/schemas";

export async function updateGuest(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: MANAGER, schema: personSchema.extend({ id: uuid() }), revalidate: ["/guests"] },
    async (d, { supabase }) => {
      const { error } = await supabase.rpc("update_guest", {
        p_guest: d.id,
        p_name: d.name,
        p_phone: d.phone,
        // The database takes null for "not said"; the generated types do not know that.
        p_birthday_month: d.birthday_month as number,
        p_consent: d.consent,
      });
      if (error) throw new ActionError(dbMessage(error));
      return "Saved.";
    },
  );
}

/** Removes the name, number and messages for good; totals keep the anonymous stamps. */
export async function eraseGuest(_previous: FormState, formData: FormData): Promise<FormState> {
  const result = await runAction(
    formData,
    {
      roles: MANAGER,
      schema: z.object({ id: uuid() }),
      revalidate: ["/guests"],
    },
    async ({ id }, { supabase }) => {
      const { error } = await supabase.rpc("erase_guest", { p_guest: id });
      if (error) throw new ActionError(dbMessage(error));
    },
  );
  if (result.status === "success") redirect("/guests");
  return result;
}
