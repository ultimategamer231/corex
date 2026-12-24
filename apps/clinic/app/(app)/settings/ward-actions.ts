"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { must, requiredText, runAction, uuid } from "@/lib/action";
import { ADMIN } from "@/lib/roles";

const PAGES = ["/settings", "/wards", "/encounters"];

const wardSchema = z.object({
  id: z.union([z.uuid(), z.literal("")]).optional(),
  name: requiredText("the name of the ward", 60),
  night_service_id: z
    .union([z.uuid(), z.literal("")])
    .optional()
    .transform((v) => v || undefined),
  active: z.enum(["yes", "no"]).default("yes"),
});

/** Adds a ward, or changes its name and the price of a night there. */
export async function saveWard(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: ADMIN, schema: wardSchema, revalidate: PAGES, demoBlocked: true },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("set_ward", {
          // Null makes a new ward; the generated types do not know it.
          p_id: (d.id || null) as string,
          p_name: d.name,
          p_active: d.active === "yes",
          p_night_service_id: d.night_service_id,
        }),
      );
      return d.id ? "Saved. Nights before today keep their price." : "Added. Now add its beds.";
    },
  );
}

export async function setWardActive(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: ADMIN,
      schema: wardSchema.extend({ id: uuid() }),
      revalidate: PAGES,
      demoBlocked: true,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("set_ward", {
          p_id: d.id,
          p_name: d.name,
          p_active: d.active === "yes",
          p_night_service_id: d.night_service_id,
        }),
      );
      return d.active === "yes" ? "The ward is open again." : "The ward is closed.";
    },
  );
}

/** Beds numbered after the last one with these letters: W9, W10. */
export async function addBeds(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: ADMIN,
      schema: z.object({
        ward_id: uuid("the ward"),
        letters: z
          .string({ error: "Enter one to four letters" })
          .trim()
          .regex(/^[A-Za-z]{1,4}$/, "Enter one to four letters"),
        count: z.coerce
          .number({ error: "Enter how many" })
          .int("Enter how many")
          .min(1, "Add 1 to 50 beds at a time")
          .max(50, "Add 1 to 50 beds at a time"),
      }),
      revalidate: PAGES,
      demoBlocked: true,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("add_beds", {
          p_ward_id: d.ward_id,
          p_letters: d.letters,
          p_count: d.count,
        }),
      );
      return d.count === 1 ? "One bed added." : `${d.count} beds added.`;
    },
  );
}

export async function saveBed(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: ADMIN,
      schema: z.object({
        id: uuid("a bed"),
        name: requiredText("a short name for the bed", 12),
        used: z.enum(["yes", "no"], { error: "Choose whether the bed is used" }),
      }),
      revalidate: PAGES,
      demoBlocked: true,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("set_bed", {
          p_bed_id: d.id,
          p_name: d.name,
          p_active: d.used === "yes",
        }),
      );
      return "Saved.";
    },
  );
}

export async function saveDayStay(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: ADMIN,
      schema: z.object({
        night: z.enum(["yes", "no"], { error: "Choose one" }),
      }),
      revalidate: PAGES,
      demoBlocked: true,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("set_day_stay", { p_night: d.night === "yes" }));
      return "Saved.";
    },
  );
}
