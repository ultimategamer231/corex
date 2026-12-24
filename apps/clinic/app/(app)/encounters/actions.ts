"use server";

import { z } from "zod";
import {
  ActionError,
  found,
  must,
  optionalText,
  requiredText,
  runAction,
  uuid,
} from "@/lib/action";
import type { FormState } from "@corex/product/form-state";
import { CLINICAL, CLINICIAN } from "@/lib/roles";

const revalidate = ["/encounters", "/patients", "/queue", "/my-patients", "/"];

const noteSchema = z.object({
  encounter_id: uuid(),
  note_id: z
    .string()
    .optional()
    .transform((v) => v || null),
  complaints: optionalText,
  history: optionalText,
  examination: optionalText,
  assessment: optionalText,
  plan: optionalText,
  prescriptions_text: optionalText,
});

/** Saves the clinician's draft note for the visit; signed notes never change (CLN-03). */
export async function saveNote(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: CLINICIAN, schema: noteSchema, revalidate },
    async (d, { supabase }) => {
      const { encounter_id, note_id, ...content } = d;
      if (note_id) {
        const updated = must(
          await supabase
            .from("clinical_notes")
            .update(content)
            .eq("id", note_id)
            .is("signed_at", null)
            .select("id"),
        );
        if (updated.length === 0)
          throw new ActionError("Only your own unsigned draft can be changed.");
      } else {
        const open = found(
          await supabase.from("encounters").select("status").eq("id", encounter_id).maybeSingle(),
          "Visit not found.",
        );
        if (open.status !== "open") throw new ActionError("This visit is closed.");
        must(await supabase.from("clinical_notes").insert({ encounter_id, ...content }));
      }
      return "Draft saved.";
    },
  );
}

const referralSchema = z
  .object({
    encounter_id: uuid(),
    doctor_id: z
      .union([z.uuid(), z.literal("")])
      .optional()
      .transform((v) => v || null),
    place: optionalText.pipe(z.string().max(200, "Use at most 200 characters").nullable()),
    letter: requiredText("why you refer the patient", 4000),
  })
  .refine((d) => d.doctor_id || d.place, {
    path: ["place"],
    message: "Choose a doctor here, or write the department or hospital",
  })
  .refine((d) => !(d.doctor_id && d.place), {
    path: ["place"],
    message: "Leave this empty when you chose a doctor here",
  });

/** Sends the patient to a colleague, who answers like for any patient, or writes a letter. */
export async function referPatient(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: CLINICIAN,
      schema: referralSchema,
      revalidate: [...revalidate, "/my-patients"],
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("refer_patient", {
          p_encounter_id: d.encounter_id,
          p_letter: d.letter,
          p_doctor_id: d.doctor_id ?? undefined,
          p_place: d.place ?? undefined,
        }),
      );
      return d.doctor_id
        ? "Referred. The patient is on your colleague's list."
        : "The letter is ready to print.";
    },
  );
}

const medicineSchema = z.object({
  encounter_id: uuid(),
  medicine: requiredText("the medicine", 120),
  dose: requiredText("how much", 80),
  how_often: requiredText("how often", 80),
  days: z
    .union([
      z.literal("").transform(() => null),
      z.coerce
        .number({ error: "Enter the number of days" })
        .int("Enter whole days")
        .min(1, "At least 1 day")
        .max(365, "At most 365 days"),
    ])
    .optional(),
  note: optionalText.pipe(z.string().max(300, "Use at most 300 characters").nullable()),
  allergies_seen: z
    .string()
    .optional()
    .transform((v) => v === "on"),
  for_home: z
    .string()
    .optional()
    .transform((v) => v === "yes"),
});

/** One medicine; with an allergy on record the database wants the tick every time (CLN-28). */
export async function prescribe(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: CLINICIAN, schema: medicineSchema, revalidate },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("prescribe", {
          p_encounter_id: d.encounter_id,
          p_medicine: d.medicine,
          p_dose: d.dose,
          p_how_often: d.how_often,
          p_days: d.days ?? undefined,
          p_note: d.note ?? undefined,
          p_allergies_seen: d.allergies_seen,
          p_for_home: d.for_home,
        }),
      );
      return d.for_home ? "Added for home." : "Added to the prescription.";
    },
  );
}

export async function stopMedicine(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: CLINICIAN,
      schema: z.object({ id: uuid(), reason: requiredText("the reason", 300) }),
      revalidate,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("stop_medicine", { p_item_id: d.id, p_reason: d.reason }));
      return "Taken off.";
    },
  );
}

const idSchema = z.object({ id: uuid() });

export async function signNote(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: CLINICIAN, schema: idSchema, revalidate },
    async (d, { supabase }) => {
      must(await supabase.rpc("sign_note", { p_note_id: d.id }));
      return "Note signed. It can no longer be edited; add a correction if needed.";
    },
  );
}

/** A correction to a signed note: a new draft version that supersedes it (CLN-03). */
export async function amendNote(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: CLINICIAN, schema: idSchema, revalidate },
    async (d, { supabase }) => {
      must(await supabase.rpc("amend_note", { p_note_id: d.id }));
      return "Correction started as a new draft version. Edit and sign it below.";
    },
  );
}

export async function deleteDraft(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: CLINICIAN, schema: idSchema, revalidate },
    async (d, { supabase }) => {
      const deleted = must(
        await supabase
          .from("clinical_notes")
          .delete()
          .eq("id", d.id)
          .is("signed_at", null)
          .select("id"),
      );
      if (deleted.length === 0)
        throw new ActionError("Only your own unsigned draft can be deleted.");
      return "Draft deleted.";
    },
  );
}

const closeSchema = z.object({ id: uuid(), confirmed: z.enum(["true", "false"]) });

const orderSchema = z.object({
  encounter_id: uuid(),
  service_id: uuid("a service"),
  quantity: z.coerce
    .number({ error: "Enter the quantity" })
    .int("Enter a whole number")
    .min(1, "At least 1")
    .max(99, "At most 99"),
});

/** The price comes from the price list; the cashier sees it at once. */
export async function orderService(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: CLINICAL, schema: orderSchema, revalidate: [...revalidate, "/billing"] },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("order_service", {
          p_encounter_id: d.encounter_id,
          p_service_id: d.service_id,
          p_quantity: d.quantity,
        }),
      );
      return "Added. The cashier can take the money.";
    },
  );
}

/** Done, or given to the patient; a wrong tick can be taken back (CLN-20). */
export async function setServiceDone(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: CLINICAL,
      schema: z.object({ id: uuid(), done: z.enum(["true", "false"]) }),
      revalidate: [...revalidate, "/billing"],
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("set_charge_done", { p_charge_id: d.id, p_done: d.done === "true" }));
    },
  );
}

export async function takeOffService(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: CLINICAL,
      schema: z.object({ id: uuid(), reason: requiredText("the reason", 500) }),
      revalidate: [...revalidate, "/billing"],
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("cancel_charge", { p_charge_id: d.id, p_reason: d.reason }));
      return "Taken off.";
    },
  );
}

/** `confirmed` is sent only when the page showed what is paid and not done (CLN-20). */
export async function closeVisit(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: CLINICIAN, schema: closeSchema, revalidate },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("close_encounter", {
          p_encounter_id: d.id,
          p_confirmed: d.confirmed === "true",
        }),
      );
      return "Visit closed. The cashier can now bill it.";
    },
  );
}
