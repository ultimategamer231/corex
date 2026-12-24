"use server";

import type { Json } from "@corex/db/types/clinic";
import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { ActionError, must, optionalText, runAction, uuid } from "@/lib/action";
import { checkFile, uploadFile } from "@/lib/files";
import { parseFields } from "@/lib/lab";
import { ADMIN, CLINICAL, CLINICIAN, LAB, LAB_SETUP, type Role } from "@/lib/roles";

const revalidate = ["/lab", "/encounters", "/patients", "/"];

const askSchema = z.object({
  encounter_id: uuid(),
  service_id: uuid("a test"),
  urgent: z
    .string()
    .optional()
    .transform((v) => v === "on"),
  note: optionalText.pipe(z.string().max(500, "Use at most 500 characters").nullable()),
});

/** The test goes to the lab and its price to the cashier, at the same time. */
export async function askTest(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: CLINICAL, schema: askSchema, revalidate: [...revalidate, "/billing"] },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("ask_lab_test", {
          p_encounter_id: d.encounter_id,
          p_service_id: d.service_id,
          p_urgent: d.urgent,
          p_note: d.note ?? undefined,
        }),
      );
      return "The lab has it, and the cashier can take the money.";
    },
  );
}

const SAMPLE: readonly Role[] = [...LAB, ...CLINICAL];

export async function setSample(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: SAMPLE,
      schema: z.object({ id: uuid(), taken: z.enum(["true", "false"]) }),
      revalidate,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("set_sample_taken", {
          p_request_id: d.id,
          p_taken: d.taken === "true",
        }),
      );
    },
  );
}

const resultSchema = z.object({
  request_id: uuid(),
  after_version: z.coerce.number().int().min(0),
  note: optionalText.pipe(z.string().max(2000, "Use at most 2000 characters").nullable()),
  reason: optionalText.pipe(z.string().max(500, "Use at most 500 characters").nullable()),
});

/** The names of the boxes for what was found: "v_" and the id of the row. */
const VALUE = /^v_([\w-]{1,40})$/;

/** Sends a result, or a correction next to the one that was sent (CLN-17). */
export async function sendResult(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: LAB, schema: resultSchema, revalidate: [...revalidate, "/billing"] },
    async (d, { supabase, formData: raw }) => {
      if (d.after_version > 0 && !d.reason) throw new ActionError("Write what was wrong.");
      const values: Record<string, string> = {};
      for (const [name, value] of raw.entries()) {
        const id = VALUE.exec(name)?.[1];
        if (id && typeof value === "string" && value.trim()) values[id] = value.trim();
      }
      // Checked before anything is sent, because a sent result stays.
      const file = raw.get("file");
      const attached = file instanceof File && file.size > 0 ? file : null;
      if (attached) checkFile(attached);
      const id = must(
        await supabase.rpc("send_lab_result", {
          p_request_id: d.request_id,
          p_values: values,
          p_after_version: d.after_version,
          p_note: d.note ?? undefined,
          p_correction_reason: d.reason ?? undefined,
        }),
      );
      if (attached) {
        try {
          await uploadFile(supabase, attached, id, "lab_results");
        } catch {
          return "The result is sent, but the file did not arrive. Add the file again below.";
        }
      }
      return d.after_version ? "The correction is sent." : "The result is sent.";
    },
  );
}

/** A photo or PDF that was forgotten, or did not arrive with the result. */
export async function addResultFile(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: LAB, schema: z.object({ result_id: uuid() }), revalidate },
    async (d, { supabase, formData: raw }) => {
      const file = raw.get("file");
      if (!(file instanceof File) || file.size === 0)
        throw new ActionError("Choose a file to add.");
      await uploadFile(supabase, file, d.result_id, "lab_results");
      return "Added.";
    },
  );
}

export async function markRead(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: CLINICIAN, schema: z.object({ id: uuid() }), revalidate },
    async (d, { supabase }) => {
      must(await supabase.rpc("mark_result_read", { p_result_id: d.id }));
    },
  );
}

/** What a test measures; results that were sent keep the normal values of their day. */
export async function saveFields(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: LAB_SETUP,
      schema: z.object({ service_id: uuid("a test"), fields: z.string().max(100_000) }),
      revalidate: ["/lab"],
    },
    async (d, { supabase }) => {
      const parsed = parseFields(d.fields);
      if ("error" in parsed) throw new ActionError(parsed.error);
      must(
        await supabase.rpc("set_lab_fields", {
          p_service_id: d.service_id,
          p_fields: parsed.fields as Json,
        }),
      );
      return "Saved. New results use this.";
    },
  );
}

/** Moves something on the price list to the lab, or back to the ordinary services. */
export async function setLabTest(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: ADMIN,
      schema: z.object({ id: uuid("a service"), kind: z.enum(["lab", "service"]) }),
      revalidate: ["/lab", "/settings", "/encounters"],
    },
    async (d, { supabase }) => {
      const changed = must(
        await supabase
          .from("services")
          .update({ kind: d.kind })
          .eq("id", d.id)
          .in("kind", ["lab", "service"])
          .select("name"),
      );
      if (!changed[0]) throw new ActionError("Choose a service.");
      return d.kind === "lab"
        ? `${changed[0].name} is now a lab test.`
        : `${changed[0].name} is an ordinary service again.`;
    },
  );
}
