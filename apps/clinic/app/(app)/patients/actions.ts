"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { ActionError, isoDate, must, runAction, uuid } from "@/lib/action";
import { patientDetails as details, patientRow } from "@/lib/schemas";
import { uploadFile } from "@/lib/files";
import type { FormState } from "@corex/product/form-state";
import { CLINICAL, CLINICIAN, FRONT_DESK } from "@/lib/roles";

/**
 * Registers a patient. The id comes from the form so a retry never registers the
 * patient twice; the database numbers the patient and flags a possible duplicate
 * (same name and date of birth, or same phone), shown on the profile (CLN-08).
 */
export async function registerPatient(_p: FormState, formData: FormData): Promise<FormState> {
  let to: string | null = null;
  const result = await runAction(
    formData,
    {
      roles: FRONT_DESK,
      schema: z.intersection(
        // `booking`: somebody who booked online becomes a patient.
        z.object({ id: z.uuid(), booking: z.uuid().optional() }),
        details,
      ),
      revalidate: ["/patients", "/appointments", "/deposits", "/"],
    },
    async (d, { supabase }) => {
      const existing = await supabase.from("patients").select("id").eq("id", d.id).maybeSingle();
      if (!existing.data)
        must(
          // The database numbers the patient on insert; the placeholder is replaced.
          await supabase
            .from("patients")
            .insert({ id: d.id, patient_number: "", ...patientRow(d) }),
        );
      to = `/patients/${d.id}?registered=1`;
      if (!d.booking) return;
      must(await supabase.rpc("link_booking", { p_booking_id: d.booking, p_patient_id: d.id }));
      const appointment = must(
        await supabase.from("appointments").select("id").eq("booking_id", d.booking).single(),
      );
      to = `/appointments/${appointment.id}?linked=1`;
    },
  );
  if (to && result.status === "success") redirect(to);
  return result;
}

export async function updatePatient(_p: FormState, formData: FormData): Promise<FormState> {
  let id: string | null = null;
  const result = await runAction(
    formData,
    {
      roles: FRONT_DESK,
      schema: z.intersection(z.object({ id: uuid() }), details),
      revalidate: ["/patients"],
    },
    async (d, { supabase }) => {
      const updated = must(
        await supabase.from("patients").update(patientRow(d)).eq("id", d.id).select("id"),
      );
      if (updated.length === 0) throw new ActionError("You do not have permission to do this.");
      id = d.id;
    },
  );
  if (id && result.status === "success") redirect(`/patients/${id}`);
  return result;
}

/** A PDF, JPG or PNG for the patient's record, for clinical staff only (CLN-06). */
export async function attachFile(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: CLINICAL, schema: z.object({ patient_id: uuid() }), revalidate: ["/patients"] },
    async (d, { supabase, formData: raw }) => {
      const file = raw.get("file");
      if (!(file instanceof File) || file.size === 0)
        throw new ActionError("Choose a file to attach.");
      await uploadFile(supabase, file, d.patient_id);
      return `${file.name} attached.`;
    },
  );
}

/** Outside a ward, or to take a mistake back. Appointments that were to come are cancelled. */
export async function setDied(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: CLINICIAN,
      schema: z.object({
        id: uuid(),
        died_on: z.union([z.literal("none").transform(() => null), isoDate("the day")]),
      }),
      revalidate: ["/patients", "/appointments", "/queue"],
      // Every visitor of a demo sees the same sample patients.
      demoBlocked: true,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("set_died", { p_patient_id: d.id, p_on: d.died_on ?? undefined }));
      return d.died_on ? "Written down. Appointments to come are cancelled." : "Taken back.";
    },
  );
}
