"use server";

import type { FormState } from "@corex/product/form-state";
import { must, runAction } from "@/lib/action";
import { programSchema } from "@/lib/program-form";
import { OWNER } from "@/lib/roles";

/** A new version of the stamp card; started cards keep their rewards (LOY-06). */
export async function saveCard(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: programSchema, revalidate: ["/"], demoBlocked: true },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("save_program", {
          p_card_size: d.card_size,
          p_min_bill_minor: d.min_bill,
          p_stamps_per_day: d.stamps_per_day,
          p_reward_days: d.reward_days,
          p_birthday_item: d.birthday_item,
          p_referral_item: d.referral_item,
          p_rewards: d.steps,
        }),
      );
      return "Saved. New cards use it from now on; started cards keep their rewards.";
    },
  );
}
