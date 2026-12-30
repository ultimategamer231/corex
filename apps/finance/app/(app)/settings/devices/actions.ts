"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { must, runAction } from "@/lib/action";
import { OWNER } from "@/lib/roles";
import { words } from "@/words";

const D = words.device;
const W = D.settings;
const revalidate = ["/settings/devices", "/"];
// The database lets only the Owner through (require_owner).

export async function answerDevice(_p: FormState, form: FormData): Promise<FormState> {
  const schema = z.object({ id: z.uuid(), answer: z.enum(["yes", "no"]) });
  return runAction(form, { roles: OWNER, schema, revalidate }, async (d, { supabase }) => {
    must(await supabase.rpc("answer_device", { p_id: d.id, p_yes: d.answer === "yes" }));
    return d.answer === "yes" ? W.yesDone : W.rulesSaved;
  });
}

export async function renameDevice(_p: FormState, form: FormData): Promise<FormState> {
  const { nameError } = D.start;
  const name = z.string({ error: nameError }).trim().min(1, nameError).max(60);
  const schema = z.object({ id: z.uuid(), name });
  return runAction(form, { roles: OWNER, schema, revalidate }, async (d, { supabase }) => {
    must(await supabase.rpc("rename_device", { p_id: d.id, p_name: d.name }));
    return W.renamed;
  });
}

export async function closeDevice(_p: FormState, form: FormData): Promise<FormState> {
  const reason = z.string({ error: W.whyError }).trim().min(1, W.whyError).max(300);
  const schema = z.object({ id: z.uuid(), reason });
  return runAction(form, { roles: OWNER, schema, revalidate }, async (d, { supabase }) => {
    must(await supabase.rpc("close_device", { p_id: d.id, p_reason: d.reason }));
    return W.closed;
  });
}

const rules = z.object({
  keep_days: z.coerce.number().int(),
  numbers: z.enum(["device", "one"]),
  holder: z.uuid().or(z.literal("")).optional(),
});
/** How long a copy stays, and who gives the numbers of invoices (FIN-18, FIN-40). */
export async function saveDeviceRules(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    { roles: OWNER, schema: rules, revalidate, demoBlocked: true },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("set_device_rules", {
          p_keep_days: d.keep_days,
          p_numbers: d.numbers,
          ...(d.holder ? { p_holder_id: d.holder } : {}),
        }),
      );
      return W.rulesSaved;
    },
  );
}
