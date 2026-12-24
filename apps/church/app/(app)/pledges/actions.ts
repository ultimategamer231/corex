"use server";

import { amountField } from "@corex/product/fields";
import type { FormState } from "@corex/product/form-state";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isoDate, must, orNull, requiredText, runAction, uuid } from "@/lib/action";
import { branchFor } from "@/lib/branch-for";
import { MAX_MINOR } from "@/lib/giving-form";
import { MONEY, TREASURER } from "@/lib/roles";
import { checkbox } from "@/lib/schemas";

const revalidate = ["/"];
const amount = amountField("Enter an amount, for example 25.00", { max: MAX_MINOR });
const optionalDay = z
  .literal("")
  .transform(() => undefined)
  .or(isoDate("the last day"))
  .optional();

/** A new campaign, or its name and days changed. */
export async function saveCampaign(_previous: FormState, formData: FormData): Promise<FormState> {
  let made = "";
  const result = await runAction(
    formData,
    {
      roles: MONEY,
      schema: z.object({
        id: z.uuid(),
        branch: z.uuid({ error: "Choose a branch" }).optional(),
        name: requiredText("a name", 60),
        type: uuid("the type of giving"),
        start: isoDate("the first day"),
        end: optionalDay,
        change: checkbox,
      }),
      revalidate,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("save_campaign", {
          p_id: d.id,
          p_branch: await branchFor(d.branch),
          p_name: d.name,
          p_type: d.type,
          p_starts_on: d.start,
          p_ends_on: orNull(d.end),
        }),
      );
      if (!d.change) made = d.id;
      return "Saved.";
    },
  );
  if (made) redirect(`/pledges?show=${made}`);
  return result;
}

/** Gifts after the day it is finished no longer count for it. */
export async function finishCampaign(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    {
      roles: MONEY,
      schema: z.object({ campaign: uuid(), finish: checkbox }),
      revalidate,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("finish_campaign", { p_campaign: d.campaign, p_finish: d.finish }));
      return d.finish ? "Finished." : "Open again.";
    },
  );
}

export async function savePledge(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    {
      roles: TREASURER,
      schema: z.object({
        id: z.uuid(),
        campaign: uuid(),
        member: uuid("the member"),
        currency: z.enum(["LRD", "USD"], { error: "Choose the currency" }),
        amount,
      }),
      revalidate,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("save_pledge", {
          p_id: d.id,
          p_campaign: d.campaign,
          p_member: d.member,
          p_currency: d.currency,
          p_amount: d.amount,
        }),
      );
      return "Saved.";
    },
  );
}

export async function cancelPledge(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    {
      roles: TREASURER,
      schema: z.object({ pledge: uuid(), reason: requiredText("the reason", 200) }),
      revalidate,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("cancel_pledge", { p_pledge: d.pledge, p_reason: d.reason }));
      return "Cancelled.";
    },
  );
}
