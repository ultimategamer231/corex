"use server";

import type { SyncResponse } from "@corex/core/offline/transport";
import { product } from "@/lib/product";
import { CLINICAL, FRONT_DESK } from "@/lib/roles";
import { patientForm, patientRow, vitalsSchema } from "@/lib/schemas";

/** Stores one patient or set of vitals saved on a device while offline (SPEC.md 10.2). */
export async function syncOutbox(form: FormData): Promise<SyncResponse> {
  return product.receiveSync(form, ({ supabase, member, allowed, parse, stored }) => ({
    // The database numbers the patient and flags a possible duplicate (CLN-08).
    patients: async ({ payload }) => {
      allowed(FRONT_DESK);
      const d = parse(patientForm, payload);
      return stored(
        await supabase
          .from("patients")
          .upsert(
            { id: d.id, patient_number: "", ...patientRow(d) },
            { onConflict: "id", ignoreDuplicates: true },
          )
          .select("id"),
      );
    },
    vitals: async ({ payload }) => {
      allowed(CLINICAL);
      const d = parse(vitalsSchema, payload);
      return stored(
        await supabase
          .from("vitals")
          .upsert(
            { ...d, recorded_by: member.userId },
            { onConflict: "id", ignoreDuplicates: true },
          )
          .select("id"),
      );
    },
  }));
}
