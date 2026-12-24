"use server";

import { cleanSearch } from "@corex/product/search";
import type { FormState } from "@corex/product/form-state";
import { rows } from "@corex/product/queries";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  ActionError,
  isoDate,
  must,
  optionalText,
  orNull,
  requiredText,
  runAction,
  uuid,
} from "@/lib/action";
import { getBranches } from "@/lib/branches";
import { EXCUSE, FAMILY_ROLE, STATUS } from "@/lib/members";
import { tidyName } from "@/lib/names";
import { HEAD, OFFICE } from "@/lib/roles";
import { checkbox, keyOf, optionalDate, optionalPhone } from "@/lib/schemas";
import { getSession } from "@/lib/session";

const genderField = z.enum(["female", "male"]).or(z.literal("")).optional();

const memberSchema = z.object({
  id: z.uuid(),
  is_new: checkbox,
  branch: z.uuid({ error: "Choose a branch" }).optional(),
  first_name: requiredText("the first name", 60).transform(tidyName),
  last_name: requiredText("the last name", 60).transform(tidyName),
  gender: genderField,
  birth_date: optionalDate("the birthday"),
  phone: optionalPhone,
  address: optionalText,
  joined_on: optionalDate("the date"),
  no_messages: checkbox,
  /** Ticked after the warning that somebody with this name is already a member. */
  somebody_else: checkbox,
});

export async function saveMember(_previous: FormState, formData: FormData): Promise<FormState> {
  let id = "";
  const result = await runAction(
    formData,
    { roles: OFFICE, schema: memberSchema, revalidate: ["/members"] },
    async (d, { supabase }) => {
      const { all, current } = await getBranches();
      const branch = d.branch ?? current?.id ?? (all.length === 1 ? all[0]?.id : undefined);
      if (d.is_new && !branch) throw new ActionError("Choose a branch.");
      if (d.is_new && !d.somebody_else) {
        const [same] = must(
          await supabase
            .from("member_list")
            .select("id, number")
            .eq("branch_id", branch ?? "")
            .ilike("first_name", likeText(d.first_name))
            .ilike("last_name", likeText(d.last_name))
            // Pressing the button twice finds the member just added: not a double.
            .neq("id", d.id)
            .limit(1),
        );
        if (same)
          return {
            status: "error",
            message: `${d.first_name} ${d.last_name} is already a member: ${same.number}.`,
            data: { same: same.id ?? "" },
          };
      }
      id = must(
        await supabase.rpc("save_member", {
          p_id: d.id,
          p_branch: orNull(branch),
          p_first_name: d.first_name,
          p_last_name: d.last_name,
          p_gender: orNull(d.gender || null),
          p_birth_date: orNull(d.birth_date),
          p_phone: orNull(d.phone),
          p_address: orNull(d.address),
          p_joined_on: orNull(d.joined_on),
          p_no_messages: d.no_messages,
        }),
      );
    },
  );
  if (result.status === "success") redirect(`/members/${id}`);
  return result;
}

/** The text itself in an ILIKE filter, whatever characters it has. */
const likeText = (text: string) => text.replace(/[\\%_*]/g, (c) => (c === "*" ? "_" : `\\${c}`));

const memberField = { member: uuid("a member") };

export async function setMemberStatus(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    {
      roles: OFFICE,
      schema: z.object({ ...memberField, status: z.enum(keyOf(STATUS), { error: "Choose one" }) }),
      revalidate: ["/members"],
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("set_member_status", { p_member: d.member, p_status: d.status }));
      return "Saved.";
    },
  );
}

export async function newCard(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    { roles: OFFICE, schema: z.object(memberField), revalidate: ["/members"] },
    async (d, { supabase }) => {
      must(await supabase.rpc("new_card", { p_member: d.member }));
      return "The old card no longer works. Print the new one.";
    },
  );
}

const excuseSchema = z
  .object({
    ...memberField,
    reason: z.enum(keyOf(EXCUSE), { error: "Choose a reason" }),
    note: optionalText.pipe(z.string().max(200, "Use at most 200 characters").nullable()),
    from: isoDate("the first day"),
    until: optionalDate("the last day"),
  })
  .refine((d) => !d.until || d.until >= d.from, {
    path: ["until"],
    message: "This is before the first day",
  });

export async function saveExcuse(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    { roles: OFFICE, schema: excuseSchema, revalidate: ["/members"] },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("save_excuse", {
          p_member: d.member,
          p_reason: d.reason,
          p_note: orNull(d.note),
          p_from: d.from,
          p_until: orNull(d.until),
        }),
      );
      return "Excuse saved.";
    },
  );
}

export async function endExcuse(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    { roles: OFFICE, schema: z.object(memberField), revalidate: ["/members"] },
    async (d, { supabase }) => {
      must(await supabase.rpc("end_excuse", { p_member: d.member }));
      return "Welcome back. The excuse has ended.";
    },
  );
}

const familySchema = z.object({
  ...memberField,
  other: uuid("somebody from the list"),
  role: z.enum(keyOf(FAMILY_ROLE), { error: "Choose one" }),
  other_role: z.enum(keyOf(FAMILY_ROLE), { error: "Choose one" }),
});

export async function joinFamily(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    { roles: OFFICE, schema: familySchema, revalidate: ["/members"] },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("join_family", {
          p_member: d.member,
          p_other: d.other,
          p_role: d.role,
          p_other_role: d.other_role,
        }),
      );
      return "Saved.";
    },
  );
}

export async function leaveFamily(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    { roles: OFFICE, schema: z.object(memberField), revalidate: ["/members"] },
    async (d, { supabase }) => {
      must(await supabase.rpc("leave_family", { p_member: d.member }));
      return "Saved.";
    },
  );
}

const childSchema = z.object({
  ...memberField,
  id: z.uuid(),
  name: requiredText("the child's name", 120),
  gender: genderField,
  birth_date: optionalDate("the birthday"),
});

export async function saveChild(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    { roles: OFFICE, schema: childSchema, revalidate: ["/members"] },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("save_child", {
          p_id: d.id,
          p_member: d.member,
          p_name: d.name,
          p_gender: orNull(d.gender || null),
          p_birth_date: orNull(d.birth_date),
        }),
      );
      return "Saved.";
    },
  );
}

export async function removeChild(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    {
      roles: OFFICE,
      schema: z.object({ ...memberField, child: z.uuid() }),
      revalidate: ["/members"],
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("remove_child", { p_child: d.child, p_member: d.member }));
      return "Removed.";
    },
  );
}

/** Removes a person's details for good, when they ask for it. */
export async function eraseMember(_previous: FormState, formData: FormData): Promise<FormState> {
  const result = await runAction(
    formData,
    { roles: HEAD, schema: z.object(memberField), revalidate: ["/members"], demoBlocked: true },
    async (d, { supabase }) => {
      must(await supabase.rpc("erase_member", { p_member: d.member }));
    },
  );
  if (result.status === "success") redirect("/members");
  return result;
}

export type FoundMember = { id: string; name: string; number: string };

/** Members by name or number, for choosing one in a form. No phone numbers. */
export async function findMembers(text: string): Promise<FoundMember[]> {
  const { supabase } = await getSession();
  const { current } = await getBranches();
  const found = rows(await supabase.rpc("member_names", { p_text: cleanSearch(text) }));
  return found
    .filter((m) => !current || m.branch_id === current.id)
    .map((m) => ({ id: m.id, name: `${m.first_name} ${m.last_name}`, number: m.number }));
}
