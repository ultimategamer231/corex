"use server";

import type { FormState } from "@corex/product/form-state";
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
import { OFFICE, type Role } from "@/lib/roles";
import { checkbox, uuidList } from "@/lib/schemas";

/** The database checks which department a head leads. */
const LEADERS: readonly Role[] = [...OFFICE, "dept_head"];

const departmentSchema = z.object({
  id: z.uuid(),
  branch: z.uuid({ error: "Choose a branch" }).optional(),
  name: requiredText("the name", 60),
  meets: optionalText.pipe(z.string().max(80, "Use at most 80 characters").nullable()),
});

export async function saveDepartment(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OFFICE, schema: departmentSchema, revalidate: ["/departments"] },
    async (d, { supabase }) => {
      const { all, current } = await getBranches();
      const branch = d.branch ?? current?.id ?? (all.length === 1 ? all[0]?.id : undefined);
      if (!branch) throw new ActionError("Choose a branch.");
      must(
        await supabase.rpc("save_department", {
          p_id: d.id,
          p_branch: branch,
          p_name: d.name,
          p_meets: orNull(d.meets),
        }),
      );
      return "Saved.";
    },
  );
}

const departmentField = { department: uuid("a department") };

export async function closeDepartment(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const result = await runAction(
    formData,
    { roles: OFFICE, schema: z.object(departmentField), revalidate: ["/departments", "/members"] },
    async (d, { supabase }) => {
      must(await supabase.rpc("close_department", { p_department: d.department }));
    },
  );
  if (result.status === "success") redirect("/departments");
  return result;
}

const placeSchema = z.object({
  ...departmentField,
  member: uuid("somebody from the list"),
  part: optionalText.pipe(z.string().max(40, "Use at most 40 characters").nullable()),
});

/** Adds a member to a department, or changes what they do there. */
export async function addToDepartment(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    { roles: OFFICE, schema: placeSchema, revalidate: ["/departments", "/members"] },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("set_department_member", {
          p_department: d.department,
          p_member: d.member,
          p_in: true,
          p_part: orNull(d.part),
        }),
      );
      return "Saved.";
    },
  );
}

export async function leaveDepartment(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    {
      roles: OFFICE,
      schema: z.object({ ...departmentField, member: uuid() }),
      revalidate: ["/departments", "/members"],
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("set_department_member", {
          p_department: d.department,
          p_member: d.member,
          p_in: false,
          p_part: "",
        }),
      );
      return "Removed.";
    },
  );
}

const attendanceSchema = z.object({
  ...departmentField,
  on: isoDate("the day"),
  present: uuidList,
});

/** Who was at a rehearsal or meeting; the same day again replaces it (CHU-05). */
export async function saveDepartmentAttendance(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    { roles: LEADERS, schema: attendanceSchema, revalidate: ["/departments"] },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("save_department_attendance", {
          p_department: d.department,
          p_on: d.on,
          p_present: d.present,
        }),
      );
      return "Attendance saved.";
    },
  );
}

export async function removeMeeting(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    { roles: LEADERS, schema: z.object({ meeting: uuid() }), revalidate: ["/departments"] },
    async (d, { supabase }) => {
      must(await supabase.rpc("remove_department_meeting", { p_meeting: d.meeting }));
      return "Removed.";
    },
  );
}

const headSchema = z.object({ ...departmentField, user: uuid("a person"), on: checkbox });

export async function setHead(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    { roles: OFFICE, schema: headSchema, revalidate: ["/departments"] },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("set_department_head", {
          p_department: d.department,
          p_user: d.user,
          p_on: d.on,
        }),
      );
      return "Saved.";
    },
  );
}
