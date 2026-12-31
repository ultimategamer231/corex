"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { must, runAction, uuid } from "@/lib/action";
import { MANAGER } from "@/lib/roles";
import { words } from "@/words";

const choice = z
  .union([z.literal(""), z.uuid()])
  .optional()
  .transform((v) => v || null);
const schema = z.object({
  id: uuid(),
  kind: z.enum(["invoice", "bill", "money"]),
  project: choice,
  branch: choice,
});

/** Another project or branch for a document that is booked (FIN-102). No amount changes. */
export async function setPlace(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(form, { roles: MANAGER, schema, revalidate: ["/"] }, async (d, { supabase }) => {
    const args = {
      p_kind: d.kind,
      p_id: d.id,
      // Nothing: no project, no branch.
      p_project_id: d.project as string,
      p_branch_id: d.branch as string,
    };
    must({ data: true, error: (await supabase.rpc("set_place", args)).error });
    return words.labels.changed;
  });
}
