"use server";

import type { FormState } from "@corex/product/form-state";
import { redirect } from "next/navigation";
import { z } from "zod";
import { must, optionalText, orNull, runAction } from "@/lib/action";
import { tidyName } from "@/lib/names";
import { DESK } from "@/lib/roles";
import { checkbox, optionalPhone } from "@/lib/schemas";

const guestSchema = z.object({
  id: z.uuid().optional(),
  name: z
    .string()
    .trim()
    .min(1, "Enter the name of the guest")
    .max(120, "Use at most 120 characters")
    .transform(tidyName),
  phone: optionalPhone,
  email: z.union([z.literal(""), z.email("Enter an email address, or leave it empty")]).optional(),
  note: optionalText,
  messages_ok: checkbox,
});

export async function saveGuest(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: DESK, schema: guestSchema, revalidate: ["/"] },
    async (d, { supabase }) => {
      const id = must(
        await supabase.rpc("save_guest", {
          p_id: orNull(d.id),
          p_name: d.name,
          p_phone: orNull(d.phone),
          p_email: d.email ?? "",
          p_note: orNull(d.note),
          p_messages: d.messages_ok,
        }),
      );
      if (!d.id) redirect(`/guests/${id}`);
    },
  );
}
