"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { isoDate, must, optionalText, requiredText, runAction, uuid } from "@/lib/action";
import { CLINICAL, CLINICIAN } from "@/lib/roles";
import { parseTimes } from "@/lib/ward-care";

const PAGES = ["/wards", "/encounters", "/patients", "/my-patients", "/"];
const instant = z.union([z.literal("").transform(() => null), z.iso.datetime({ offset: true })]);

const doseSchema = z.object({
  id: uuid(),
  admission_id: uuid(),
  item_id: uuid(),
  due_at: instant,
  given: z.enum(["yes", "no"]),
  reason: optionalText.pipe(z.string().max(300, "Use at most 300 characters").nullable()),
});

/** Given, or not given with the reason. The id comes from the page: a second press is the same tick. */
export async function tickDose(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: CLINICAL, schema: doseSchema, revalidate: PAGES },
    async (d, { supabase }) => {
      const given = d.given === "yes";
      must(
        await supabase.rpc("tick_dose", {
          p_id: d.id,
          p_admission_id: d.admission_id,
          p_item_id: d.item_id,
          p_given: given,
          p_due_at: d.due_at ?? undefined,
          p_reason: d.reason ?? undefined,
        }),
      );
      return given ? "Ticked as given." : "Written down. The doctor sees the reason.";
    },
  );
}

/** A mistake: the old tick stays, and the new one says what was wrong (CLN-22). */
export async function correctDose(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: CLINICAL,
      schema: z.object({
        id: uuid(),
        dose_id: uuid(),
        given: z.enum(["yes", "no"]),
        reason: requiredText("what was wrong", 300),
      }),
      revalidate: PAGES,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("correct_dose", {
          p_id: d.id,
          p_dose_id: d.dose_id,
          p_given: d.given === "yes",
          p_why: d.reason,
          p_reason: d.given === "no" ? d.reason : undefined,
        }),
      );
      return "Corrected. The first tick stays in the history.";
    },
  );
}

export async function setMedicineTimes(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: CLINICAL,
      schema: z.object({
        admission_id: uuid(),
        item_id: uuid(),
        times: z.string().transform((text, ctx) => {
          const times = parseTimes(text);
          if (times && times.length <= 12) return times;
          ctx.addIssue({ code: "custom", message: "Write times like 08:00, 14:00, 20:00" });
          return z.NEVER;
        }),
      }),
      revalidate: PAGES,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("set_medicine_times", {
          p_admission_id: d.admission_id,
          p_item_id: d.item_id,
          p_times: d.times,
        }),
      );
      return d.times.length ? "The times are on the chart." : "Given only when needed.";
    },
  );
}

export async function askWard(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: CLINICIAN,
      schema: z.object({
        admission_id: uuid(),
        body: requiredText("what the ward should do", 300),
      }),
      revalidate: PAGES,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("ask_ward", { p_admission_id: d.admission_id, p_body: d.body }));
      return "The ward sees it.";
    },
  );
}

export async function setOrderDone(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: CLINICAL,
      schema: z.object({ id: uuid(), done: z.enum(["yes", "no"]) }),
      revalidate: PAGES,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("set_ward_order_done", { p_order_id: d.id, p_done: d.done === "yes" }),
      );
    },
  );
}

export async function setVitalsEvery(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: CLINICIAN,
      schema: z.object({
        admission_id: uuid(),
        hours: z.union([z.literal("none").transform(() => null), z.coerce.number().int()]),
      }),
      revalidate: PAGES,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("set_vitals_every", {
          p_admission_id: d.admission_id,
          // Null: no fixed times; the generated types do not know it.
          p_hours: d.hours as number,
        }),
      );
      return "Saved.";
    },
  );
}

export async function setStayDoctor(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: CLINICIAN,
      schema: z.object({ admission_id: uuid(), doctor_id: uuid("a doctor") }),
      revalidate: PAGES,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("set_stay_doctor", {
          p_admission_id: d.admission_id,
          p_doctor_id: d.doctor_id,
        }),
      );
      return "Saved. The visit went to this doctor too.";
    },
  );
}

const noteSchema = z.object({
  admission_id: uuid(),
  body: requiredText("the note", 1000),
  handover: z.enum(["yes", "no"]),
});

export async function writeWardNote(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: CLINICAL, schema: noteSchema, revalidate: PAGES },
    async (d, { supabase }) => {
      const handover = d.handover === "yes";
      must(
        await supabase.rpc("write_ward_note", {
          p_admission_id: d.admission_id,
          p_body: d.body,
          p_handover: handover,
        }),
      );
      return handover ? "Saved. The next shift reads it first." : "Note saved.";
    },
  );
}

export async function readHandover(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: CLINICAL, schema: z.object({ id: uuid() }), revalidate: PAGES },
    async (d, { supabase }) => {
      must(await supabase.rpc("read_handover", { p_note_id: d.id }));
    },
  );
}

const text = (max: number) =>
  optionalText.pipe(
    z
      .string()
      .max(max, `Use at most ${String(max)} characters`)
      .nullable(),
  );
const summarySchema = z
  .object({
    admission_id: uuid(),
    what_it_was: text(1000),
    what_was_done: text(2000),
    at_home: text(2000),
    come_back_on: z.union([z.literal("").transform(() => null), isoDate("the day")]),
    come_back_to: z.union([z.literal("").transform(() => null), uuid("a doctor")]),
    why: text(300).optional(),
    then: z.enum(["draft", "sign"]),
  })
  .superRefine((d, ctx) => {
    if (d.then !== "sign") return;
    if (!d.what_it_was)
      ctx.addIssue({ code: "custom", path: ["what_it_was"], message: "Write what it was" });
    if (!d.what_was_done)
      ctx.addIssue({ code: "custom", path: ["what_was_done"], message: "Write what was done" });
  });

/** A draft, or signed: after that only a new version corrects it (CLN-03). */
export async function saveSummary(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: CLINICIAN, schema: summarySchema, revalidate: PAGES },
    async (d, { supabase }) => {
      const sign = d.then === "sign";
      must(
        await supabase.rpc("save_summary", {
          p_admission_id: d.admission_id,
          p_what_it_was: d.what_it_was ?? "",
          p_what_was_done: d.what_was_done ?? "",
          p_at_home: d.at_home ?? "",
          p_sign: sign,
          p_come_back_on: d.come_back_on ?? undefined,
          p_come_back_to: d.come_back_to ?? undefined,
          p_why: d.why ?? undefined,
        }),
      );
      return sign ? "Signed. Print it for the patient." : "Draft saved.";
    },
  );
}
