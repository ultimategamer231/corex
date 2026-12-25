"use server";

import type { FormState } from "@corex/product/form-state";
import { amountField } from "@corex/product/fields";
import { z } from "zod";
import {
  ActionError,
  createMemberUser,
  must,
  optionalText,
  requiredText,
  runAction,
} from "@/lib/action";
import { FEATURE_IDS } from "@/lib/features";
import { OWNER, ROLE_LABEL, ROLES } from "@/lib/roles";
import { dayList, timeOfDay } from "@/lib/schemas";

const hotelSchema = z.object({
  org_name: requiredText("the name of the hotel", 80),
  address: optionalText,
  phone: optionalText,
  email: z
    .string()
    .trim()
    .transform((v) => v || null)
    .pipe(z.email("Enter a valid email address").nullable()),
});

export async function saveHotel(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: hotelSchema, revalidate: ["/"], demoBlocked: true },
    async (d, { supabase }) => {
      must(await supabase.from("settings").update(d).eq("id", true));
      return "Saved.";
    },
  );
}

export async function switchFeature(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OWNER,
      schema: z.object({ id: z.enum(FEATURE_IDS), on: z.enum(["true", "false"]) }),
      revalidate: ["/"],
      demoBlocked: true,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("set_feature", { p_id: d.id, p_on: d.on === "true" }));
      return "Saved.";
    },
  );
}

const whole = (label: string, min: number, max: number) =>
  z.coerce
    .number({ error: `Enter ${label}` })
    .int(`Enter ${label}`)
    .min(min, `Enter ${label}, at least ${min}`)
    .max(max, `Enter ${label}, at most ${max}`);

const timesSchema = z.object({
  day_starts: timeOfDay,
  check_in_from: timeOfDay,
  check_out_until: timeOfDay,
  late_until: timeOfDay,
  late_percent: whole("a percentage", 0, 100),
  day_use_hours: whole("the hours", 1, 12),
  free_cancel_days: whole("the days", 0, 60),
  weekend: dayList,
});

export async function saveTimes(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: timesSchema, revalidate: ["/"], demoBlocked: true },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("save_times", {
          p_day_starts: d.day_starts,
          p_check_in_from: d.check_in_from,
          p_check_out_until: d.check_out_until,
          p_late_until: d.late_until,
          p_late_percent: d.late_percent,
          p_day_use_hours: d.day_use_hours,
          p_free_cancel_days: d.free_cancel_days,
          p_weekend_days: d.weekend,
        }),
      );
      return "Saved.";
    },
  );
}

const limitsSchema = z.object({
  front_discount: whole("a percentage", 0, 100),
  manager_discount: whole("a percentage", 0, 100),
  expense_usd: amountField("Enter an amount, or 0", { zero: true }),
  expense_lrd: amountField("Enter an amount, or 0", { zero: true, max: 10_000_000_000n }),
  tax_name: optionalText,
  tax_percent: z.coerce
    .number({ error: "Enter a percentage, or 0" })
    .min(0, "Enter a percentage, or 0")
    .lt(100, "Enter less than 100"),
});

export async function saveLimits(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: limitsSchema, revalidate: ["/"], demoBlocked: true },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("save_limits", {
          p_front_discount: d.front_discount,
          p_manager_discount: d.manager_discount,
          p_expense_usd: d.expense_usd,
          p_expense_lrd: d.expense_lrd,
          p_tax_name: d.tax_name ?? "",
          p_tax_percent: d.tax_percent,
        }),
      );
      return "Saved.";
    },
  );
}

const roleField = z.enum(ROLES, { error: "Choose a role" });
const staffSchema = z.object({
  email: z.email("Enter a valid email address").transform((v) => v.toLowerCase()),
  display_name: requiredText("the name", 80),
  role: roleField,
});

/** Creates a sign-in with a temporary password shown once. */
export async function addStaff(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: staffSchema, revalidate: ["/settings"], demoBlocked: true },
    async (d, { supabase }) => {
      const { password } = await createMemberUser(supabase, {
        email: d.email,
        displayName: d.display_name,
        role: d.role,
      });
      return `Account created for ${d.email}. Temporary password: ${password} (shown once; ask them to change it).`;
    },
  );
}

const roleSchema = z.object({
  user_id: z.uuid({ error: "Choose a person" }),
  role: roleField,
});

/** A second role for somebody who already signs in, such as a front desk who also runs the restaurant. */
export async function addRole(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: roleSchema, revalidate: ["/settings"], demoBlocked: true },
    async (d, { supabase }) => {
      const [person] = must(
        await supabase.from("memberships").select("display_name").eq("user_id", d.user_id).limit(1),
      );
      if (!person) throw new ActionError("This person is no longer a user.");
      must(
        await supabase
          .from("memberships")
          .insert({ user_id: d.user_id, role: d.role, display_name: person.display_name }),
      );
      return `${person.display_name} is now also ${ROLE_LABEL[d.role]}.`;
    },
  );
}

const statusSchema = z.object({
  user_id: z.uuid(),
  role: roleField,
  status: z.enum(["active", "suspended"]),
});

export async function setStaffStatus(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: statusSchema, revalidate: ["/settings"], demoBlocked: true },
    async (d, { supabase }) => {
      must(
        await supabase
          .from("memberships")
          .update({ status: d.status })
          .eq("user_id", d.user_id)
          .eq("role", d.role),
      );
      return d.status === "suspended" ? "Access suspended." : "Access restored.";
    },
  );
}
