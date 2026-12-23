"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { ActionError, must, requiredText, runAction, uuid } from "@/lib/action";
import { REGISTRAR } from "@/lib/roles";
import { minutes, overlapping } from "@/lib/timetable";

const opts = <T>(schema: z.ZodType<T>) => ({
  roles: REGISTRAR,
  schema,
  revalidate: ["/timetable", "/timetable/times"],
});

const lessonSchema = z.object({
  /** The lesson that is there now, when there is one. */
  id: z.union([z.literal(""), z.uuid()]).optional(),
  weekday: z.coerce.number().int().min(1).max(6),
  school_period_id: uuid("a time"),
  section_subject_id: uuid("a subject"),
  room: z.string().trim().max(40, "Use at most 40 characters").optional(),
});

/** Adds or changes one lesson. The database refuses a class or a teacher in two places. */
export async function saveLesson(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, opts(lessonSchema), async (d, { supabase }) => {
    const subject = must(
      await supabase
        .from("section_subjects")
        .select("section_id, sections(academic_year_id)")
        .eq("id", d.section_subject_id)
        .maybeSingle(),
    );
    const row = {
      weekday: d.weekday,
      school_period_id: d.school_period_id,
      section_subject_id: d.section_subject_id,
      room: d.room || null,
      // The database copies these from the class subject again.
      section_id: subject.section_id,
      academic_year_id: subject.sections?.academic_year_id ?? "",
    };
    if (d.id) must(await supabase.from("timetable_slots").update(row).eq("id", d.id).select("id"));
    else must(await supabase.from("timetable_slots").insert(row).select("id"));
    return "Lesson saved.";
  });
}

export async function removeLesson(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, opts(z.object({ id: uuid() })), async (d, { supabase }) => {
    must(await supabase.from("timetable_slots").delete().eq("id", d.id).select("id"));
    return "Lesson removed.";
  });
}

const time = (what: string) =>
  z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:\d\d)?$/, `Enter ${what}`);

const timeSchema = z
  .object({
    id: z.union([z.literal(""), z.uuid()]).optional(),
    name: requiredText("a name", 40),
    starts_at: time("when it starts"),
    ends_at: time("when it ends"),
    is_break: z.literal("yes").optional(),
  })
  .refine((d) => minutes(d.ends_at) > minutes(d.starts_at), {
    path: ["ends_at"],
    message: "It must end after it starts",
  });

/** Adds or changes a lesson time. Times stay in order because they are sorted by the clock. */
export async function saveTime(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, opts(timeSchema), async (d, { supabase }) => {
    const times = must(
      await supabase.from("school_periods").select("id, name, starts_at, ends_at"),
    );
    const clash = overlapping(times, { ...d, id: d.id || undefined });
    if (clash) throw new ActionError(`This overlaps with ${clash.name}.`);
    if (d.id && d.is_break) {
      const { count, error } = await supabase
        .from("timetable_slots")
        .select("id", { count: "exact", head: true })
        .eq("school_period_id", d.id);
      if (error) throw new ActionError(error.message);
      if (count) throw new ActionError("There are lessons at this time, so it cannot be a break.");
    }
    const row = {
      name: d.name,
      starts_at: d.starts_at,
      ends_at: d.ends_at,
      is_break: d.is_break === "yes",
      sort_order: minutes(d.starts_at) + 1,
    };
    if (d.id) must(await supabase.from("school_periods").update(row).eq("id", d.id).select("id"));
    else must(await supabase.from("school_periods").insert(row).select("id"));
    return `${d.name} saved.`;
  });
}

export async function removeTime(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, opts(z.object({ id: uuid() })), async (d, { supabase }) => {
    const { error } = await supabase.from("school_periods").delete().eq("id", d.id);
    if (error?.code === "23503")
      throw new ActionError("There are lessons at this time. Move or remove them first.");
    if (error) must({ data: null, error });
    return "Lesson time removed.";
  });
}
