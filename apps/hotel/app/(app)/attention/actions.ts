"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { must, optionalText, orNull, runAction } from "@/lib/action";
import { OFFICE } from "@/lib/roles";

const ALL_PAGES = ["/"];

/** Once more, now that the reason is gone. */
export async function retryEntry(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OFFICE, schema: z.object({ id: z.uuid() }), revalidate: ALL_PAGES },
    async ({ id }, { supabase }) => {
      const answer = must(await supabase.rpc("retry_entry", { p_id: id }));
      return answer === "done"
        ? "It is in the system now."
        : { status: "error", message: "It still needs you. Read the reason in the list." };
    },
  );
}

/** Looked at, or done in another way. */
export async function settleEntry(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OFFICE,
      schema: z.object({ id: z.uuid(), reason: optionalText }),
      revalidate: ALL_PAGES,
    },
    async ({ id, reason }, { supabase }) => {
      must(await supabase.rpc("settle_entry", { p_id: id, p_note: orNull(reason) }));
      return "Done.";
    },
  );
}
