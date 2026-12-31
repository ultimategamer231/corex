"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { runAction, uuid } from "@/lib/action";
import { decimalOf } from "@/lib/amounts";
import { mustAt } from "@/lib/at-field";
import { FieldError } from "@/lib/entries";
import { sharedSchema } from "@/lib/grant-schema";
import { requirePart } from "@/lib/parts";
import { MANAGER } from "@/lib/roles";
import { saveAndOpen } from "@/lib/save-and-open";
import { words } from "@/words";

const W = words.shared;

/** How a cost is divided from a day on (FIN-61). What was divided before keeps its key. */
export async function saveShared(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    sharedSchema,
    async ({ id, ...d }, { supabase, country }) => {
      await requirePart("projects");
      const parts = d.parts.map((p) => {
        const share = Number(decimalOf(p.share, country, 4) ?? 0);
        if (!(share > 0)) throw new FieldError("parts", W.errors.parts);
        return { project: p.project, share };
      });
      const { error } = await supabase.rpc("save_shared", { p_id: id, p: { ...d, parts } });
      mustAt({ data: true, error }, { name: "name", from: "from", parts: "parts" });
      return `/projects/shared/${id}?done=saved`;
    },
    MANAGER,
  );
}

export async function finishShared(_p: FormState, form: FormData): Promise<FormState> {
  const schema = z.object({ id: uuid(), done: z.enum(["yes", "no"]) });
  return runAction(form, { roles: MANAGER, schema, revalidate: ["/"] }, async (d, { supabase }) => {
    await requirePart("projects");
    const done = d.done === "yes";
    const { error } = await supabase.rpc("finish_project", { p_id: d.id, p_done: done });
    mustAt({ data: true, error }, {});
    return done ? W.finished : W.reopened;
  });
}
