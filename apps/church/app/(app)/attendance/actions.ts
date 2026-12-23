"use server";

import type { FormState } from "@corex/product/form-state";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ActionError, isoDate, must, requiredText, runAction, uuid } from "@/lib/action";
import { getBranches } from "@/lib/branches";
import { OFFICE } from "@/lib/roles";
import { checkbox, timeOfDay } from "@/lib/schemas";

const where = { branch: z.uuid({ error: "Choose a branch" }).optional() };

async function branchFor(chosen: string | undefined): Promise<string> {
  const { all, current } = await getBranches();
  const branch = chosen ?? current?.id ?? (all.length === 1 ? all[0]?.id : undefined);
  if (!branch) throw new ActionError("Choose a branch.");
  return branch;
}

const revalidate = ["/attendance", "/door", "/members"];

const serviceSchema = z.object({
  ...where,
  id: z.uuid(),
  name: requiredText("the name", 60),
  date: isoDate("the date"),
  time: timeOfDay,
  main: checkbox,
});

/** Adds a service that is held once, or changes one. */
export async function saveService(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    { roles: OFFICE, schema: serviceSchema, revalidate },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("save_service", {
          p_id: d.id,
          p_branch: await branchFor(d.branch),
          p_name: d.name,
          p_date: d.date,
          p_starts_at: d.time,
          p_main: d.main,
        }),
      );
      return "Saved.";
    },
  );
}

export async function cancelService(_previous: FormState, formData: FormData): Promise<FormState> {
  const result = await runAction(
    formData,
    { roles: OFFICE, schema: z.object({ service: uuid() }), revalidate },
    async (d, { supabase }) => {
      must(await supabase.rpc("cancel_service", { p_service: d.service }));
    },
  );
  if (result.status === "success") redirect("/attendance");
  return result;
}

const timeSchema = z.object({
  ...where,
  id: z.uuid(),
  name: requiredText("the name", 60),
  weekday: z.coerce.number({ error: "Choose a day" }).int().min(0).max(6),
  time: timeOfDay,
  main: checkbox,
  stop: checkbox,
});

/** A service of every week; `stop` ends it, and keeps the ones already held. */
export async function saveServiceTime(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    { roles: OFFICE, schema: timeSchema, revalidate },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("save_service_time", {
          p_id: d.id,
          p_branch: await branchFor(d.branch),
          p_name: d.name,
          p_weekday: d.weekday,
          p_starts_at: d.time,
          p_main: d.main,
          p_active: !d.stop,
        }),
      );
      return d.stop ? "No longer every week." : "Saved.";
    },
  );
}

export async function officeUndo(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    { roles: OFFICE, schema: z.object({ service: uuid(), member: uuid() }), revalidate },
    async (d, { supabase }) => {
      must(await supabase.rpc("undo_check_in", { p_service: d.service, p_member: d.member }));
      return "Removed.";
    },
  );
}

export async function removeGuest(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    { roles: OFFICE, schema: z.object({ guest: uuid() }), revalidate },
    async (d, { supabase }) => {
      must(await supabase.rpc("remove_guest", { p_guest: d.guest }));
      return "Removed.";
    },
  );
}
