"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { must, optionalText, orNull, runAction } from "@/lib/action";
import { OWNER } from "@/lib/roles";
import { uuidList } from "@/lib/schemas";

const whole = (min: number, max: number) =>
  z.coerce
    .number({ error: "Enter a whole number" })
    .int("Enter a whole number")
    .min(min, `${min} at least`)
    .max(max, `${max} at most`);

export async function saveOnline(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OWNER,
      schema: z.object({
        // Not on the form while the deposit is switched off; then it stays as it is.
        pay_to: z.string().trim().max(120).optional(),
        hold_hours: whole(1, 72),
        days: whole(1, 730),
        nights: whole(1, 366),
        types: uuidList,
        note: optionalText,
      }),
      revalidate: ["/"],
      demoBlocked: true,
    },
    async (d, { supabase }) => {
      const { data: now } = await supabase.from("rules").select("online_pay_to").maybeSingle();
      must(
        await supabase.rpc("save_online", {
          p_days: d.days,
          p_nights: d.nights,
          p_hold_hours: d.hold_hours,
          p_pay_to: orNull(d.pay_to ?? now?.online_pay_to),
          p_note: orNull(d.note),
          p_types: d.types,
        }),
      );
      return "Saved. Guests see it at once.";
    },
  );
}
