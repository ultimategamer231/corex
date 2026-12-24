"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { must, optionalText, requiredText, runAction, uuid } from "@/lib/action";
import { CLINICAL, CLINICIAN, FRONT_DESK } from "@/lib/roles";
import { LEAVING_IDS } from "@/lib/wards";

const PAGES = ["/wards", "/encounters", "/patients", "/my-patients", "/queue", "/billing", "/"];

const askSchema = z.object({
  encounter_id: uuid(),
  ward_id: uuid("the ward"),
  reason: requiredText("why the patient stays", 500),
});

/** The doctor asks; reception or a nurse gives the bed. */
export async function askBed(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: CLINICIAN, schema: askSchema, revalidate: PAGES },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("ask_admission", {
          p_encounter_id: d.encounter_id,
          p_ward_id: d.ward_id,
          p_reason: d.reason,
        }),
      );
      return "Asked for. The front desk chooses the bed.";
    },
  );
}

export async function takeBackWish(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: CLINICAL,
      schema: z.object({ id: uuid(), reason: requiredText("why", 300) }),
      revalidate: PAGES,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("cancel_admission", { p_admission_id: d.id, p_reason: d.reason }));
      return "The patient does not wait for a bed any more.";
    },
  );
}

/** One bed for one patient, also when two people press together (CLN-21). */
export async function giveBed(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: FRONT_DESK,
      schema: z.object({ id: uuid("the patient"), bed_id: uuid("a bed") }),
      revalidate: PAGES,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("give_bed", { p_admission_id: d.id, p_bed_id: d.bed_id }));
      return "The patient has the bed.";
    },
  );
}

export async function movePatient(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: FRONT_DESK,
      schema: z.object({
        id: uuid("the patient"),
        bed_id: uuid("a bed"),
        reason: optionalText.pipe(z.string().max(200, "Use at most 200 characters").nullable()),
      }),
      revalidate: PAGES,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("move_patient", {
          p_admission_id: d.id,
          p_bed_id: d.bed_id,
          p_reason: d.reason ?? undefined,
        }),
      );
      return "Moved. The old bed is being cleaned.";
    },
  );
}

/** A bed waits after every patient until somebody says it is clean (CLN-23). */
export async function setBedClean(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: FRONT_DESK,
      schema: z.object({ id: uuid(), clean: z.enum(["yes", "no"]) }),
      revalidate: PAGES,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("set_bed_clean", { p_bed_id: d.id, p_clean: d.clean === "yes" }));
      return d.clean === "yes" ? "The bed is free." : "Marked for cleaning.";
    },
  );
}

/** The doctor's word that the patient may leave; empty takes it back. */
export async function letGo(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: CLINICAL,
      schema: z.object({
        id: uuid(),
        how: z.union([z.enum(LEAVING_IDS), z.literal("stays")], {
          error: "Choose how the patient leaves",
        }),
      }),
      revalidate: PAGES,
    },
    async (d, { supabase }) => {
      const stays = d.how === "stays";
      must(
        await supabase.rpc("let_go", {
          p_admission_id: d.id,
          // Null takes the word back; the generated types do not know it.
          p_how: (stays ? null : d.how) as string,
        }),
      );
      return stays ? "The patient stays." : "Saved. The front desk sees it.";
    },
  );
}

/** The bed is free after this. An open bill never keeps a patient (CLN-25). */
export async function patientLeft(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: FRONT_DESK, schema: z.object({ id: uuid() }), revalidate: PAGES },
    async (d, { supabase }) => {
      must(await supabase.rpc("leave_bed", { p_admission_id: d.id }));
      return "The patient has left. The bed is being cleaned.";
    },
  );
}
