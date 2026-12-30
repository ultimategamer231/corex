"use server";

import { z } from "zod";
import { isoDate, must, requiredText, runAction, uuid } from "@/lib/action";
import { toMinor } from "@/lib/finance";
import { rateArgs, rateDivides, rateText } from "@/lib/rates";
import type { FormState } from "@corex/product/form-state";
import { MANAGER } from "@/lib/roles";

const accountSchema = z.object({
  id: uuid(),
  name: requiredText("the account name", 80),
  type: z.enum(["cash", "bank", "mobile_money"], { error: "Choose the type" }),
  currency: z.enum(["USD", "LRD"], { error: "Choose the currency" }),
  opening_balance: z
    .string()
    .trim()
    .regex(/^-?\d{1,3}(,?\d{3})*(\.\d{1,2})?$/, "Enter an amount like 1250.50")
    .optional()
    .or(z.literal("")),
  opened_on: isoDate("the opening date"),
  fx_rate: rateText,
  fx_divides: rateDivides,
});

/** Adds a cash, bank or mobile money account with its opening balance. */
export async function createAccount(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: MANAGER, schema: accountSchema, revalidate: ["/"] },
    async (d, { supabase }) => {
      const raw = d.opening_balance || "0";
      const negative = raw.startsWith("-");
      const minor = toMinor(negative ? raw.slice(1) : raw, d.currency);
      must(
        await supabase.rpc("add_money_account", {
          p_id: d.id,
          p_name: d.name,
          p_type: d.type,
          p_currency: d.currency,
          p_opening_minor: negative ? -minor : minor,
          p_opened_on: d.opened_on,
          ...rateArgs(d),
        }),
      );
      return `Account ${d.name} added.`;
    },
  );
}

const activeSchema = z.object({
  id: uuid(),
  name: requiredText("the account name", 80),
  active: z.enum(["true", "false"]),
});

/** Closes or reopens an account; closed accounts keep their history. */
export async function setAccountActive(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: MANAGER, schema: activeSchema, revalidate: ["/"] },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("change_money_account", {
          p_id: d.id,
          p_name: d.name,
          p_active: d.active === "true",
        }),
      );
      return d.active === "true" ? "Account reopened." : "Account closed.";
    },
  );
}
