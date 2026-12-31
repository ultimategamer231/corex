"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { must, runAction, uuid } from "@/lib/action";
import { besideFields, mustAt } from "@/lib/at-field";
import { hoursData, hoursSchema } from "@/lib/hours-schema";
import { requirePart } from "@/lib/parts";
import { MANAGER, RECORDERS } from "@/lib/roles";
import { saveAndOpen } from "@/lib/save-and-open";
import { words } from "@/words";

const W = words.hours;

/** The hours of one day (F17). The database lets staff write only their own (FIN-104). */
export async function saveHours(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    hoursSchema,
    async (d, { supabase }) => {
      await requirePart("hours");
      const p = { ...hoursData(d), ...(d.seen ? { seen: d.seen } : {}) };
      mustAt(await supabase.rpc("save_hours", { p_id: d.id, p }), {
        employee: d.needs_who ? "employee" : "",
        date: "date",
        minutes: "time",
        project: "project",
      });
      return d.seen ? `/hours/${d.id}?done=saved` : "/hours?done=saved";
    },
    RECORDERS,
  );
}

const ids = z.string().transform((text, ctx): string[] => {
  const list = text.split(",").filter(Boolean);
  if (list.length === 0 || list.length > 500 || !list.every((x) => z.uuid().safeParse(x).success))
    ctx.addIssue({ code: "custom", message: W.errors.choose });
  return list;
});

export async function approveHours(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    { roles: MANAGER, schema: z.object({ ids }), revalidate: ["/"] },
    async (d, { supabase }) => {
      const done = must(await supabase.rpc("answer_hours", { p_ids: d.ids, p_yes: true }));
      return W.approved(Math.max(done, 1));
    },
  );
}

export async function sendHoursBack(_p: FormState, form: FormData): Promise<FormState> {
  const schema = z.object({
    ids,
    reason: z.string({ error: W.errors.reason }).trim().min(1, W.errors.reason).max(500),
  });
  return runAction(form, { roles: MANAGER, schema, revalidate: ["/"] }, (d, { supabase }) =>
    besideFields(async () => {
      mustAt(
        await supabase.rpc("answer_hours", { p_ids: d.ids, p_yes: false, p_reason: d.reason }),
        { reason: "reason" },
      );
      return W.sentBack;
    }),
  );
}

export async function dropHours(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    z.object({ id: uuid() }),
    async (d, { supabase }) => {
      must({ data: true, error: (await supabase.rpc("drop_hours", { p_id: d.id })).error });
      return "/hours?done=removed";
    },
    RECORDERS,
  );
}
