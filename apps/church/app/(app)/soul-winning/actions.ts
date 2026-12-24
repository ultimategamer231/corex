"use server";

import type { FormState } from "@corex/product/form-state";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isoDate, must, optionalText, orNull, requiredText, runAction, uuid } from "@/lib/action";
import { branchFor } from "@/lib/branch-for";
import { tidyName } from "@/lib/names";
import { FOLLOWERS, OFFICE } from "@/lib/roles";
import { keyOf, optionalDate, optionalPhone } from "@/lib/schemas";
import { NEXT_STEP, NOTE_KIND } from "@/lib/souls";

const revalidate = ["/"];
const optionalId = z
  .literal("")
  .transform(() => undefined)
  .or(z.uuid())
  .optional();

/** Adds somebody the church met, or changes their details. */
export async function saveContact(_previous: FormState, formData: FormData): Promise<FormState> {
  let made = "";
  const result = await runAction(
    formData,
    {
      roles: FOLLOWERS,
      schema: z.object({
        id: z.uuid(),
        branch: z.uuid({ error: "Choose a branch" }).optional(),
        name: requiredText("the name", 120).transform(tidyName),
        phone: optionalPhone,
        address: optionalText,
        met_where: optionalText,
        met_on: isoDate("the day"),
        team: optionalId,
        follower: optionalId,
        is_new: z.literal("on").optional(),
      }),
      revalidate,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("save_contact", {
          p_id: d.id,
          // The database keeps the branch of somebody it knows.
          p_branch: d.is_new ? await branchFor(d.branch) : orNull<string>(undefined),
          p_name: d.name,
          p_phone: orNull(d.phone),
          p_address: orNull(d.address),
          p_met_where: orNull(d.met_where),
          p_met_on: d.met_on,
          p_department: orNull(d.team),
          p_follower: orNull(d.follower),
        }),
      );
      if (d.is_new) made = d.id;
      return "Saved.";
    },
  );
  if (made) redirect(`/soul-winning/${made}`);
  return result;
}

/** A guest who asked for nothing at the door, followed up all the same. */
export async function followGuest(_previous: FormState, formData: FormData): Promise<FormState> {
  let contact = "";
  const result = await runAction(
    formData,
    { roles: OFFICE, schema: z.object({ guest: uuid() }), revalidate },
    async (d, { supabase }) => {
      contact = must(await supabase.rpc("follow_guest", { p_guest: d.guest }));
    },
  );
  if (contact) redirect(`/soul-winning/${contact}`);
  return result;
}

export async function addNote(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    {
      roles: FOLLOWERS,
      schema: z
        .object({
          id: z.uuid(),
          contact: uuid(),
          kind: z.enum(keyOf(NOTE_KIND), { error: "Choose what it was" }),
          body: requiredText("what happened", 1000),
          on: isoDate("the day"),
          done_by: optionalText,
          next: z.enum(keyOf(NEXT_STEP)).or(z.literal("")).optional(),
          next_on: optionalDate("the day"),
        })
        .refine((d) => !d.next || d.next_on, { path: ["next_on"], error: "Choose the day" }),
      revalidate,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("add_contact_note", {
          p_id: d.id,
          p_contact: d.contact,
          p_kind: d.kind,
          p_body: d.body,
          p_on: d.on,
          p_done_by: orNull(d.done_by),
          p_next: orNull(d.next || null) as string,
          p_next_on: orNull(d.next ? d.next_on : null) as string,
        }),
      );
      return "Saved.";
    },
  );
}

export async function removeNote(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    { roles: FOLLOWERS, schema: z.object({ note: uuid() }), revalidate },
    async (d, { supabase }) => {
      must(await supabase.rpc("remove_contact_note", { p_note: d.note }));
      return "Removed.";
    },
  );
}

export async function moveContact(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    {
      roles: FOLLOWERS,
      schema: z.object({
        contact: uuid(),
        stage: z.enum(["new", "contacted", "visiting", "ready"]),
      }),
      revalidate,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("move_contact", { p_contact: d.contact, p_stage: d.stage }));
      return "Saved.";
    },
  );
}

export async function stopContact(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    {
      roles: FOLLOWERS,
      schema: z.object({ contact: uuid(), reason: requiredText("why", 200) }),
      revalidate,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("stop_contact", { p_contact: d.contact, p_reason: d.reason }));
      return "Saved.";
    },
  );
}

/** They joined: a new member, or one the office added already. */
export async function joinContact(_previous: FormState, formData: FormData): Promise<FormState> {
  let member = "";
  const result = await runAction(
    formData,
    {
      roles: OFFICE,
      schema: z.object({
        contact: uuid(),
        first_name: requiredText("the first name", 60).transform(tidyName),
        last_name: requiredText("the last name", 60).transform(tidyName),
        gender: z.enum(["female", "male"]).or(z.literal("")).optional(),
        joined_on: isoDate("the day"),
      }),
      revalidate,
    },
    async (d, { supabase }) => {
      member = must(
        await supabase.rpc("join_contact", {
          p_contact: d.contact,
          p_member: orNull<string>(undefined),
          p_first_name: d.first_name,
          p_last_name: d.last_name,
          p_gender: orNull(d.gender || null) as string,
          p_joined_on: d.joined_on,
        }),
      );
    },
  );
  if (member) redirect(`/members/${member}`);
  return result;
}

export async function joinExisting(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OFFICE,
      schema: z.object({ contact: uuid(), member: z.uuid({ error: "Choose a member" }) }),
      revalidate,
    },
    async (d, { supabase }) => {
      const none = orNull<string>(undefined);
      must(
        await supabase.rpc("join_contact", {
          p_contact: d.contact,
          p_member: d.member,
          p_first_name: none,
          p_last_name: none,
          p_gender: none,
          p_joined_on: none,
        }),
      );
      return "Saved.";
    },
  );
}

export async function eraseContact(_previous: FormState, formData: FormData): Promise<FormState> {
  const result = await runAction(
    formData,
    { roles: OFFICE, schema: z.object({ contact: uuid() }), revalidate },
    async (d, { supabase }) => {
      must(await supabase.rpc("erase_contact", { p_contact: d.contact }));
    },
  );
  if (result.status === "success") redirect("/soul-winning");
  return result;
}
