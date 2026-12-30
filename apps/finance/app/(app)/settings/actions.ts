"use server";

import { isAnyCurrency } from "@corex/core/money-any";
import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import {
  ActionError,
  createMemberUser,
  isoDate,
  must,
  optionalText,
  runAction,
  uuid,
} from "@/lib/action";
import { MANAGER, OWNER, ROLES } from "@/lib/roles";
import { words } from "@/words";

const W = words.setup;
const B = W.business;
const P = W.people;
const C = W.categories;
const M = W.currencies;

const settingsSchema = z.object({
  org_name: z.string().trim().min(1, B.errors.name).max(160),
  address: optionalText,
  phone: optionalText,
  email: optionalText,
  letterhead_text: optionalText,
});

/** Name and address of the business, on every document (CORE-01). */
export async function saveSettings(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: settingsSchema, revalidate: ["/"], demoBlocked: true },
    async (d, { supabase }) => {
      must(await supabase.from("settings").update(d).eq("id", true));
      return W.saved;
    },
  );
}

/** How reports count invoices when nobody chooses (FIN-31). */
export async function saveBasis(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: MANAGER,
      schema: z.object({ basis: z.enum(["billed", "paid"]) }),
      revalidate: ["/"],
      demoBlocked: true,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("set_report_basis", { p_basis: d.basis }));
      return W.saved;
    },
  );
}

export async function saveYear(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: ["owner"],
      schema: z.object({
        month: z.coerce.number({ error: B.errors.month }).int().min(1).max(12),
      }),
      revalidate: ["/"],
      demoBlocked: true,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("set_year_first_month", { p_month: d.month }));
      return W.saved;
    },
  );
}

const categorySchema = z.object({
  name: z.string().trim().min(1, C.errors.name).max(80),
  type: z.enum(["income", "cost"], { error: C.errors.type }),
});

export async function addCategory(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: MANAGER, schema: categorySchema, revalidate: ["/settings/categories"] },
    async (d, { supabase }) => {
      must(await supabase.rpc("add_category", { p_name: d.name, p_type: d.type }));
      return C.added(d.name);
    },
  );
}

export async function setCategoryActive(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: MANAGER,
      schema: z.object({ id: uuid(), active: z.enum(["true", "false"]) }),
      revalidate: ["/settings/categories"],
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("show_category", { p_id: d.id, p_shown: d.active === "true" }));
      return d.active === "true" ? C.wasShown : C.wasHidden;
    },
  );
}

const currency = z.string({ error: M.errors.currency }).refine(isAnyCurrency, M.errors.currency);

/** Which currencies the lists offer (FIN-15). */
export async function offerCurrency(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: MANAGER,
      schema: z.object({ code: currency, used: z.enum(["true", "false"]) }),
      revalidate: ["/"],
      demoBlocked: true,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("use_currency", { p_code: d.code, p_used: d.used === "true" }));
      return d.used === "true" ? M.added(d.code) : M.removed(d.code);
    },
  );
}

const rateSchema = z
  .object({
    date: isoDate("the date"),
    from_currency: currency,
    to_currency: currency,
    rate: z
      .string()
      .trim()
      .regex(/^\d+([.,]\d{1,10})?$/, M.errors.rate)
      .transform((v) => v.replace(",", "."))
      .refine((v) => Number(v) > 0, M.errors.zero),
  })
  .refine((v) => v.from_currency !== v.to_currency, {
    path: ["to_currency"],
    message: M.errors.same,
  });

/** A rate that fills in new entries; saved entries keep their own (FIN-03). */
export async function addRate(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: MANAGER, schema: rateSchema, revalidate: ["/settings/currencies"] },
    async (d, { supabase }) => {
      must(
        await supabase
          .from("exchange_rates")
          .upsert({ ...d, rate: Number(d.rate) }, { onConflict: "date,from_currency,to_currency" }),
      );
      return M.saved;
    },
  );
}

const userSchema = z.object({
  email: z.email(P.errors.email).transform((v) => v.toLowerCase()),
  display_name: z.string().trim().min(1, P.errors.name).max(120),
  role: z.enum(ROLES, { error: P.errors.role }),
});

/** Creates a sign-in with a temporary password shown once (SPEC.md 5.3, D25). */
export async function createUser(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: userSchema, revalidate: ["/settings/people"], demoBlocked: true },
    async (d, { supabase }) => {
      const { password } = await createMemberUser(supabase, {
        email: d.email,
        displayName: d.display_name,
        role: d.role,
      });
      return P.created(d.email, password);
    },
  );
}

const statusSchema = z.object({
  user_id: z.uuid(),
  role: z.string().min(1),
  status: z.enum(["active", "suspended"]),
});

export async function setMembershipStatus(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: statusSchema, revalidate: ["/settings/people"], demoBlocked: true },
    async (d, { supabase, member }) => {
      if (d.user_id === member.userId) throw new ActionError(P.notSelf);
      must(
        await supabase
          .from("memberships")
          .update({ status: d.status })
          .eq("user_id", d.user_id)
          .eq("role", d.role),
      );
      return d.status === "suspended" ? P.wasStopped : P.wasRestored;
    },
  );
}
