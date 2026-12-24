"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { ActionError, must, runAction, uuid } from "@/lib/action";
import type { FormState } from "@corex/product/form-state";
import { vitalsSchema } from "@/lib/schemas";
import { CLINICAL, CLINICIAN, FRONT_DESK } from "@/lib/roles";

/** Every page that shows where a patient is. */
const PLACES = ["/queue", "/my-patients", "/billing", "/"];

/** Adds a walk-in patient to today's queue; an emergency is seen first (CLN-15). */
export async function addWalkIn(_p: FormState, formData: FormData): Promise<FormState> {
  let id: string | null = null;
  const result = await runAction(
    formData,
    {
      roles: FRONT_DESK,
      schema: z.object({
        patient_id: uuid("the patient"),
        emergency: z
          .literal("on")
          .optional()
          .transform((v) => v === "on"),
      }),
      revalidate: PLACES,
    },
    async (d, { supabase }) => {
      id = must(
        await supabase.rpc("add_walk_in", { p_patient_id: d.patient_id, p_emergency: d.emergency }),
      );
    },
  );
  // Straight on to choosing a doctor for this patient.
  if (id && result.status === "success") redirect(`/queue?send=${id}#send`);
  return result;
}

/** Asks a doctor to take the patient; the doctor answers on their own screen (CLN-14). */
export async function sendToDoctor(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: FRONT_DESK,
      schema: z.object({ id: uuid(), doctor_id: uuid("a doctor") }),
      revalidate: PLACES,
    },
    async (d, { supabase, member }) => {
      must(
        await supabase.rpc("send_to_doctor", { p_queue_entry_id: d.id, p_doctor_id: d.doctor_id }),
      );
      return d.doctor_id === member.userId
        ? "This is your patient now."
        : "Sent. The doctor's answer appears here.";
    },
  );
}

const answerSchema = z.object({
  id: uuid(),
  accept: z.enum(["yes", "no"]),
  reason: z.string().trim().max(200, "Use at most 200 characters").optional(),
});

/** The doctor's yes or no; a no goes back to the front desk with its words. */
export async function answerRequest(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: CLINICIAN, schema: answerSchema, revalidate: PLACES },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("answer_request", {
          p_request_id: d.id,
          p_accept: d.accept === "yes",
          p_note: d.reason || undefined,
        }),
      );
      return d.accept === "yes" ? "Accepted." : "The front desk sends the patient to someone else.";
    },
  );
}

/** Marks an emergency, or takes the mark away; the activity log keeps who did. */
export async function setEmergency(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: FRONT_DESK,
      schema: z.object({ id: uuid(), on: z.enum(["true", "false"]) }),
      revalidate: PLACES,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("set_emergency", { p_queue_entry_id: d.id, p_on: d.on === "true" }));
      return d.on === "true" ? "Marked as an emergency." : "No longer an emergency.";
    },
  );
}

const statusSchema = z.object({
  id: uuid(),
  status: z.enum(["waiting", "with_nurse", "done"]),
});

/** Moves a patient along the queue; visits are opened and closed by the clinician. */
export async function setQueueStatus(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: FRONT_DESK, schema: statusSchema, revalidate: PLACES },
    async (d, { supabase }) => {
      const updated = must(
        await supabase
          .from("queue_entries")
          .update({ status: d.status })
          .eq("id", d.id)
          .is("encounter_id", null)
          .neq("status", "done")
          .select("id"),
      );
      if (updated.length === 0)
        throw new ActionError("This patient is already with a doctor or has left.");
      return d.status === "done" ? "Removed from the queue." : "Queue updated.";
    },
  );
}

/**
 * Records vitals at intake or during a visit (Clinician and Nurse, CLN-01). The id
 * comes from the form, so a retried save never records the same vitals twice.
 */
export async function recordVitals(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: CLINICAL, schema: vitalsSchema, revalidate: [...PLACES, "/encounters", "/patients"] },
    async (d, { supabase, member }) => {
      const exists = await supabase.from("vitals").select("id").eq("id", d.id).maybeSingle();
      if (exists.data) return "Vitals recorded.";
      must(await supabase.from("vitals").insert({ ...d, recorded_by: member.userId }));
      return "Vitals recorded.";
    },
  );
}

/** Opens the visit for a queued patient and goes to the encounter screen. */
export async function startVisit(_p: FormState, formData: FormData): Promise<FormState> {
  let id: string | null = null;
  const result = await runAction(
    formData,
    { roles: CLINICIAN, schema: z.object({ id: uuid() }), revalidate: PLACES },
    async (d, { supabase }) => {
      id = must(await supabase.rpc("start_encounter", { p_queue_entry_id: d.id }));
    },
  );
  if (id && result.status === "success") redirect(`/encounters/${id}`);
  return result;
}
