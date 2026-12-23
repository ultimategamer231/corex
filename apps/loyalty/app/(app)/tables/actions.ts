"use server";

import { randomInt } from "node:crypto";
import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { ActionError, must, requiredText, runAction, uuid } from "@/lib/action";
import { newLabels } from "@/lib/places";
import { MANAGER } from "@/lib/roles";

/** No letters or digits that look alike when typed from a print. */
const LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";
const newCode = () =>
  Array.from({ length: 10 }, () => LETTERS.charAt(randomInt(LETTERS.length))).join("");

const MAX_PLACES = 300;

const addSchema = z.object({
  label: requiredText("a name", 32),
  count: z.coerce
    .number({ error: "Enter 1 to 50" })
    .int("Enter 1 to 50")
    .min(1, "Enter 1 to 50")
    .max(50, "Enter 1 to 50"),
});

export async function addPlaces(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: MANAGER, schema: addSchema, revalidate: ["/tables"] },
    async ({ label, count }, { supabase }) => {
      const taken = must(await supabase.from("tables").select("label")).map((t) => t.label);
      if (taken.length + count > MAX_PLACES)
        throw new ActionError(`A business can have up to ${MAX_PLACES} QR codes.`);
      const labels = newLabels(label, count, taken);
      if (!labels) throw new ActionError(`${label} is already in the list.`);
      must(
        await supabase.from("tables").insert(labels.map((l) => ({ label: l, code: newCode() }))),
      );
      return labels.length === 1 ? `${labels[0]} added.` : `${labels.length} QR codes added.`;
    },
  );
}

export async function renamePlace(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: MANAGER,
      schema: z.object({ id: uuid(), label: requiredText("a name", 40) }),
      revalidate: ["/tables"],
    },
    async ({ id, label }, { supabase }) => {
      must(await supabase.from("tables").update({ label }).eq("id", id));
      return "Renamed. The printed code still works.";
    },
  );
}

export async function setPlaceActive(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: MANAGER,
      schema: z.object({ id: uuid(), active: z.enum(["true", "false"]) }),
      revalidate: ["/tables"],
    },
    async ({ id, active }, { supabase }) => {
      must(
        await supabase
          .from("tables")
          .update({ active: active === "true" })
          .eq("id", id),
      );
      return active === "true" ? "Back in use." : "Taken out of the list and the print.";
    },
  );
}
