"use server";

import type { FormState } from "@corex/product/form-state";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isoDate, must, orNull, requiredText, runAction, uuid } from "@/lib/action";
import { branchFor } from "@/lib/branch-for";
import { AUDIENCE } from "@/lib/events";
import { tidyName } from "@/lib/names";
import { OFFICE } from "@/lib/roles";
import { checkbox, keyOf, timeOfDay } from "@/lib/schemas";

const revalidate = ["/"];
const short = (max: number) =>
  z.string().trim().max(max, `Use at most ${max} characters`).optional();

export async function saveEvent(_previous: FormState, formData: FormData): Promise<FormState> {
  let made = "";
  const result = await runAction(
    formData,
    {
      roles: OFFICE,
      schema: z
        .object({
          id: z.uuid(),
          is_new: checkbox,
          branch: z.uuid({ error: "Choose a branch" }).optional(),
          name: requiredText("the name", 80),
          date: isoDate("the day"),
          time: timeOfDay,
          place: short(80),
          reading: short(60),
          note: short(500),
          audience: z.enum(keyOf(AUDIENCE)),
          department: z.uuid().or(z.literal("")).optional(),
        })
        .refine((d) => d.audience !== "department" || d.department, {
          path: ["department"],
          error: "Choose the department",
        }),
      revalidate,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("save_event", {
          p_id: d.id,
          p_branch: d.is_new ? await branchFor(d.branch) : orNull<string>(undefined),
          p_name: d.name,
          p_date: d.date,
          p_time: d.time,
          p_place: orNull(d.place),
          p_reading: orNull(d.reading),
          p_note: orNull(d.note),
          p_audience: d.audience,
          p_department: orNull(d.department || null) as string,
        }),
      );
      if (d.is_new) made = d.id;
      return "Saved.";
    },
  );
  if (made) redirect(`/events/${made}`);
  return result;
}

/** From the Bible page: the passage that will be read. */
export async function setReading(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    {
      roles: OFFICE,
      schema: z.object({
        event: z.uuid({ error: "Choose the event" }),
        reading: requiredText("the passage", 60),
      }),
      revalidate,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("set_event_reading", { p_event: d.event, p_reading: d.reading }));
      return `${d.reading} is the reading now.`;
    },
  );
}

export async function cancelEvent(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    { roles: OFFICE, schema: z.object({ event: uuid(), cancel: checkbox }), revalidate },
    async (d, { supabase }) => {
      must(await supabase.rpc("cancel_event", { p_event: d.event, p_cancel: d.cancel }));
      return d.cancel ? "Cancelled." : "It takes place again.";
    },
  );
}

export async function setEventPerson(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    {
      roles: OFFICE,
      schema: z.object({
        event: uuid(),
        member: z.uuid({ error: "Choose a member" }),
        on: checkbox,
      }),
      revalidate,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("set_event_person", {
          p_event: d.event,
          p_member: d.member,
          p_on: d.on,
        }),
      );
      return "Saved.";
    },
  );
}

/** What somebody told the office. */
export async function answerEvent(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    {
      roles: OFFICE,
      schema: z.object({
        event: uuid(),
        member: z.uuid({ error: "Choose a member" }),
        answer: z.enum(["yes", "no", "none"], { error: "Choose the answer" }),
      }),
      revalidate,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("answer_event", {
          p_event: d.event,
          p_member: d.member,
          p_answer: orNull(d.answer === "none" ? null : d.answer) as string,
        }),
      );
      return "Saved.";
    },
  );
}

export async function addPart(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    {
      roles: OFFICE,
      schema: z
        .object({
          id: z.uuid(),
          event: uuid(),
          member: z.uuid().optional(),
          name: short(120),
          part: requiredText("what they do", 80),
        })
        .refine((d) => d.member || d.name, {
          path: ["name"],
          error: "Choose a member or write a name",
        }),
      revalidate,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("save_event_part", {
          p_id: d.id,
          p_event: d.event,
          p_member: orNull(d.member),
          p_name: orNull(d.name && tidyName(d.name)) as string,
          p_part: d.part,
        }),
      );
      return "Saved.";
    },
  );
}

export async function removePart(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    { roles: OFFICE, schema: z.object({ part: uuid() }), revalidate },
    async (d, { supabase }) => {
      must(await supabase.rpc("remove_event_part", { p_part: d.part }));
      return "Removed.";
    },
  );
}
