"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { ActionError, isoDate, must, requiredText, runAction, uuid } from "@/lib/action";
import { KINDS } from "@/lib/calendar";
import { CALENDAR_EDITORS } from "@/lib/roles";

const opts = <T>(schema: z.ZodType<T>) => ({
  roles: CALENDAR_EDITORS,
  schema,
  revalidate: ["/calendar", "/"],
});

const GONE = "This date is not in the calendar any more.";

const dateSchema = z
  .object({
    /** Empty for a new date. */
    id: z.union([z.literal(""), z.uuid()]),
    title: requiredText("a title", 120),
    kind: z.enum(Object.keys(KINDS) as [keyof typeof KINDS], { error: "Choose what it is" }),
    starts_on: isoDate("the day"),
    ends_on: z.union([z.literal(""), isoDate("the last day")]).optional(),
    starts_at: z
      .union([z.literal(""), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:\d\d)?$/, "Enter a time")])
      .optional(),
    note: z.string().trim().max(500, "Use at most 500 characters").optional(),
  })
  .refine((d) => !d.ends_on || d.ends_on >= d.starts_on, {
    path: ["ends_on"],
    message: "The last day must not be before the first",
  });

/** Adds or changes a date in the school's calendar, which every member sees. */
export async function saveDate(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, opts(dateSchema), async ({ id, ...d }, { supabase }) => {
    const row = {
      title: d.title,
      kind: d.kind,
      starts_on: d.starts_on,
      ends_on: d.ends_on || d.starts_on,
      starts_at: d.starts_at || null,
      note: d.note || null,
    };
    const saved = must(
      id
        ? await supabase.from("calendar_events").update(row).eq("id", id).select("id")
        : await supabase.from("calendar_events").insert(row).select("id"),
    );
    if (saved.length === 0) throw new ActionError(GONE);
    return id ? "Date saved." : `${d.title} is in the calendar.`;
  });
}

export async function removeDate(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, opts(z.object({ id: uuid() })), async (d, { supabase }) => {
    const gone = must(await supabase.from("calendar_events").delete().eq("id", d.id).select("id"));
    if (gone.length === 0) throw new ActionError(GONE);
    return "Date removed.";
  });
}
