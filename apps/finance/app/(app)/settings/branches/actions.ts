"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { must, optionalText, runAction, uuid } from "@/lib/action";
import { besideFields, mustAt } from "@/lib/at-field";
import { requirePart } from "@/lib/parts";
import { MANAGER } from "@/lib/roles";
import { words } from "@/words";

const W = words.branches;
const choice = z
  .union([z.literal(""), z.uuid()])
  .optional()
  .transform((v) => v || null);
const settings = <T>(schema: z.ZodType<T>) => ({
  roles: MANAGER,
  schema,
  revalidate: ["/"],
  demoBlocked: true,
});

const branchSchema = z.object({
  id: uuid(),
  kind: z.enum(["branch", "department"], { error: W.errors.kind }),
  name: z.string({ error: W.errors.name }).trim().min(1, W.errors.name).max(80),
  parent: choice,
  note: optionalText.pipe(z.string().max(500).nullable()),
  /** Only asked of one that exists. */
  asked: z.literal("yes").optional(),
  active: z.string().optional(),
});

/** A branch or a department (F17). Settings are never saved in a demo. */
export async function saveBranch(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(form, settings(branchSchema), ({ id, asked, active, ...d }, { supabase }) =>
    besideFields(async () => {
      await requirePart("branches");
      const p = { ...d, active: !asked || active !== undefined };
      mustAt(await supabase.rpc("save_branch", { p_id: id, p }), {
        name: "name",
        parent: "parent",
        kind: "kind",
      });
      return W.saved;
    }),
  );
}

/** The days of a shop of another system count for this branch. */
export async function setShopBranch(_p: FormState, form: FormData): Promise<FormState> {
  const schema = z.object({ shop: uuid(), branch: choice });
  return runAction(form, settings(schema), async (d, { supabase }) => {
    await requirePart("branches");
    const args = { p_shop_id: d.shop, p_branch_id: d.branch as string };
    must({ data: true, error: (await supabase.rpc("set_shop_branch", args)).error });
    return W.saved;
  });
}
