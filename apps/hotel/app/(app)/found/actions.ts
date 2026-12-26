"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { must, optionalText, orNull, requiredText, runAction } from "@/lib/action";
import { DESK, OFFICE } from "@/lib/roles";

const ALL_PAGES = ["/"];

export async function setKeptAt(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: DESK,
      schema: z.object({ id: z.uuid(), kept_at: requiredText("where it is", 80) }),
      revalidate: ALL_PAGES,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("set_kept_at", { p_id: d.id, p_kept_at: d.kept_at }));
      return "Saved.";
    },
  );
}

const backSchema = z
  .object({
    id: z.uuid(),
    /** One of the last guests of the room, or nothing for somebody else. */
    guest: z.union([z.uuid(), z.literal("")]).optional(),
    name: z.string().trim().max(120, "Use at most 120 characters").optional(),
    note: optionalText,
  })
  .refine((d) => d.guest || d.name, { path: ["name"], message: "Write down who got it" });

export async function giveBack(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: DESK, schema: backSchema, revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("give_back", {
          p_id: d.id,
          p_guest: orNull(d.guest || null),
          p_name: orNull(d.name),
          p_note: orNull(d.note),
        }),
      );
      return "Written down. It is with its owner again.";
    },
  );
}

export async function giveAway(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OFFICE,
      schema: z.object({ id: z.uuid(), reason: requiredText("what happened to it", 300) }),
      revalidate: ALL_PAGES,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("give_away", { p_id: d.id, p_note: d.reason }));
      return "Written down.";
    },
  );
}
