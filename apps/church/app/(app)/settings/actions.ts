"use server";

import type { Json } from "@corex/db/types/church";
import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import {
  ActionError,
  createMemberUser,
  dbMessage,
  must,
  optionalText,
  orNull,
  requiredText,
  runAction,
} from "@/lib/action";
import { getSettings } from "@/lib/org";
import { HEAD, ROLE_LABEL, ROLES } from "@/lib/roles";
import { checkbox, uuidList } from "@/lib/schemas";
import type { ChurchDb } from "@/lib/supabase";

const churchSchema = z.object({
  org_name: requiredText("the name of the church", 80),
  address: optionalText,
  phone: optionalText,
  email: z
    .string()
    .trim()
    .transform((v) => v || null)
    .pipe(z.email("Enter a valid email address").nullable()),
  member_prefix: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase() || null)
    .pipe(
      z
        .string()
        .regex(/^[A-Z]{2,5}$/, "Use 2 to 5 letters")
        .nullable(),
    ),
});

export async function saveChurch(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: HEAD, schema: churchSchema, revalidate: ["/"], demoBlocked: true },
    async ({ member_prefix, ...details }, { supabase }) => {
      const { config } = await getSettings();
      must(
        await supabase
          .from("settings")
          // The rest of the settings stays as it is.
          .update({ ...details, config: { ...config, member_prefix } as NonNullable<Json> })
          .eq("id", true),
      );
      return "Saved.";
    },
  );
}

const branchSchema = z.object({
  id: z.uuid().optional(),
  name: requiredText("the name of the branch", 80),
  address: optionalText,
});

export async function saveBranch(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: HEAD, schema: branchSchema, revalidate: ["/"], demoBlocked: true },
    async (d, { supabase }) => {
      const { error } = await supabase.rpc("save_branch", {
        p_id: orNull(d.id),
        p_name: d.name,
        p_address: orNull(d.address),
      });
      if (error) throw new ActionError(dbMessage(error));
      return d.id ? "Saved." : `${d.name} is open. Give its people access under Users.`;
    },
  );
}

export async function setBranchActive(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: HEAD,
      schema: z.object({ id: z.uuid(), active: z.enum(["yes", "no"]) }),
      revalidate: ["/"],
      demoBlocked: true,
    },
    async (d, { supabase }) => {
      const { error } = await supabase.rpc("set_branch_active", {
        p_branch: d.id,
        p_active: d.active === "yes",
      });
      if (error) throw new ActionError(dbMessage(error));
      return d.active === "yes" ? "Open again." : "Closed.";
    },
  );
}

const roleField = z.enum(ROLES, { error: "Choose a role" });
const branchesField = {
  /** "all", or "some" with the branches that are ticked. Missing with one branch. */
  scope: z.enum(["all", "some"]).optional(),
  branches: uuidList,
};
type Scope = { scope?: "all" | "some"; branches: string[] };

function checkScope({ scope, branches }: Scope) {
  if (scope === "some" && branches.length === 0) throw new ActionError("Choose a branch.");
}

async function giveBranches(db: ChurchDb, user: string, { scope, branches }: Scope) {
  if (!scope) return;
  const { error } = await db.rpc("set_staff_branches", {
    p_user: user,
    p_all: scope === "all",
    p_branches: branches,
  });
  if (error) throw new ActionError(dbMessage(error));
}

const staffSchema = z.object({
  email: z.email("Enter a valid email address").transform((v) => v.toLowerCase()),
  display_name: requiredText("the name", 80),
  role: roleField,
  ...branchesField,
});

/** Creates a sign-in with a temporary password shown once. */
export async function addStaff(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: HEAD, schema: staffSchema, revalidate: ["/settings"], demoBlocked: true },
    async (d, { supabase }) => {
      checkScope(d);
      const { userId, password } = await createMemberUser(supabase, {
        email: d.email,
        displayName: d.display_name,
        role: d.role,
      });
      await giveBranches(supabase, userId, d);
      return `Account created for ${d.email}. Temporary password: ${password} (shown once; ask them to change it).`;
    },
  );
}

const roleSchema = z.object({
  user_id: z.uuid({ error: "Choose a person" }),
  role: roleField,
});

/** A second role for somebody who already signs in, such as a treasurer who leads the choir. */
export async function addRole(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: HEAD, schema: roleSchema, revalidate: ["/settings"], demoBlocked: true },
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
    { roles: HEAD, schema: statusSchema, revalidate: ["/settings"], demoBlocked: true },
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

const scopeSchema = z.object({ user_id: z.uuid(), ...branchesField });

export async function setStaffBranches(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    formData,
    { roles: HEAD, schema: scopeSchema, revalidate: ["/settings"], demoBlocked: true },
    async (d, { supabase }) => {
      checkScope(d);
      await giveBranches(supabase, d.user_id, d);
      return "Saved.";
    },
  );
}

/** Whether pastors see who gave what; the treasurer sees who changed it (CHU-14). */
export async function setGivingNames(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: HEAD,
      schema: z.object({ open: checkbox }),
      revalidate: ["/"],
      demoBlocked: true,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("set_giving_names", { p_open: d.open }));
    },
  );
}

const typeSchema = z.object({
  id: z.uuid().optional(),
  name: requiredText("the name", 40),
  active: checkbox,
});

export async function saveGivingType(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: HEAD, schema: typeSchema, revalidate: ["/"], demoBlocked: true },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("save_giving_type", {
          p_id: orNull(d.id),
          p_name: d.name,
          p_active: d.active,
        }),
      );
    },
  );
}
