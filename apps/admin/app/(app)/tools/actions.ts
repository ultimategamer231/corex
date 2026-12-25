"use server";

import { z } from "zod";
import { must, runAction } from "@/lib/action";
import { uuid } from "@/lib/fields";
import type { FormState } from "@/lib/form-state";

const personRef = z.object({ personId: uuid("an account") });

/** Deletes an account for somebody who asked for it. The log has no name in it (ACC-09). */
export async function deletePerson(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { schema: personRef, revalidate: ["/tools"] },
    async ({ personId }, session) => {
      const { error } = await session.supabase.rpc("tools_remove_person", { p_person: personId });
      must({ data: true, error });
      return "Account deleted.";
    },
  );
}
