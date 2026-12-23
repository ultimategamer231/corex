"use server";

import type { FormState } from "@corex/product/form-state";
import { amountField } from "@corex/product/fields";
import { rows } from "@corex/product/queries";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ActionError, isoDate, must, orNull, requiredText, runAction, uuid } from "@/lib/action";
import { getBranches } from "@/lib/branches";
import { type Gift, METHOD } from "@/lib/giving";
import { countedLines, MAX_MINOR } from "@/lib/giving-form";
import { COUNTERS, MONEY, TREASURER } from "@/lib/roles";
import { checkbox, keyOf } from "@/lib/schemas";

const revalidate = ["/"];
const amount = amountField("Enter an amount, for example 25.00", { max: MAX_MINOR });
const amountOrZero = amountField("Enter an amount, or 0", { zero: true, max: MAX_MINOR });
const currency = z.enum(["LRD", "USD"], { error: "Choose the currency" });
const reference = z.string().trim().max(60, "Use at most 60 characters").optional();
const branch = z.uuid({ error: "Choose a branch" }).optional();
const optionalMember = z.uuid().optional();
const giver = z.string().trim().max(120, "Use at most 120 characters").optional();

async function branchFor(chosen: string | undefined): Promise<string> {
  const { all, current } = await getBranches();
  const id = chosen ?? current?.id ?? (all.length === 1 ? all[0]?.id : undefined);
  if (!id) throw new ActionError("Choose a branch.");
  return id;
}

/** Opens the page of a day, made now if it is the first time. */
export async function openDay(_previous: FormState, formData: FormData): Promise<FormState> {
  let day = "";
  const result = await runAction(
    formData,
    { roles: COUNTERS, schema: z.object({ branch, date: isoDate("the date") }), revalidate },
    async (d, { supabase }) => {
      day = rows(
        await supabase.rpc("open_day", { p_branch: await branchFor(d.branch), p_on: d.date }),
      );
    },
  );
  if (result.status === "success") redirect(`/giving/${day}`);
  return result;
}

export async function removeDay(_previous: FormState, formData: FormData): Promise<FormState> {
  const result = await runAction(
    formData,
    { roles: TREASURER, schema: z.object({ day: uuid() }), revalidate },
    async (d, { supabase }) => {
      must(await supabase.rpc("remove_day", { p_day: d.day }));
    },
  );
  if (result.status === "success") redirect("/giving");
  return result;
}

export async function submitCount(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    { roles: COUNTERS, schema: z.object({ day: uuid() }), revalidate },
    async (d, { supabase }) => {
      const { lines, wrong } = countedLines(formData);
      if (wrong) throw new ActionError("Check the amounts. Write them like 1,250 or 18.50.");
      must(
        await supabase.rpc("submit_count", {
          p_day: d.day,
          p_lines: Object.entries(lines).map(([key, value]) => {
            const [type = "", code = ""] = key.split(":");
            return { type, currency: code, amount: value };
          }),
        }),
      );
    },
  );
}

export async function closeDay(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    { roles: TREASURER, schema: z.object({ day: uuid() }), revalidate },
    async (d, { supabase }) => {
      must(await supabase.rpc("close_day", { p_day: d.day }));
      return "Closed.";
    },
  );
}

const giftSchema = z.object({
  id: z.uuid(),
  branch,
  date: isoDate("the date"),
  member: optionalMember,
  giver,
  type: uuid("what it is for"),
  currency,
  amount,
});

export async function addEnvelope(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    { roles: TREASURER, schema: giftSchema, revalidate },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("add_gift", {
          p_id: d.id,
          p_branch: await branchFor(d.branch),
          p_on: d.date,
          p_member: orNull(d.member),
          p_giver: orNull(d.giver),
          p_type: d.type,
          p_currency: d.currency,
          p_amount: d.amount,
          p_method: "cash",
          p_reference: orNull<string>(null),
          p_checked: false,
        }),
      );
      return "Saved. Next envelope.";
    },
  );
}

export async function addPayment(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    {
      roles: TREASURER,
      schema: giftSchema.extend({
        method: z.enum(keyOf(METHOD), { error: "Choose how it was paid" }),
        reference,
        checked: checkbox,
      }),
      revalidate,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("add_gift", {
          p_id: d.id,
          p_branch: await branchFor(d.branch),
          p_on: d.date,
          p_member: orNull(d.member),
          p_giver: orNull(d.giver),
          p_type: d.type,
          p_currency: d.currency,
          p_amount: d.amount,
          p_method: d.method,
          p_reference: orNull(d.reference),
          p_checked: d.checked,
        }),
      );
      return d.checked ? "Saved." : "Saved. It counts once you have checked it.";
    },
  );
}

export async function confirmPayment(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    { roles: TREASURER, schema: z.object({ gift: uuid(), reference }), revalidate },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("check_gift", {
          p_gift: d.gift,
          p_found: true,
          p_reference: orNull(d.reference),
          p_reason: orNull<string>(null),
        }),
      );
      return "Checked. It counts now.";
    },
  );
}

const reasonSchema = z.object({ gift: uuid(), reason: requiredText("the reason", 200) });

export async function rejectPayment(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    { roles: TREASURER, schema: reasonSchema, revalidate },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("check_gift", {
          p_gift: d.gift,
          p_found: false,
          p_reference: orNull<string>(null),
          p_reason: d.reason,
        }),
      );
      return "Rejected.";
    },
  );
}

export async function cancelEnvelope(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    { roles: TREASURER, schema: reasonSchema, revalidate },
    async (d, { supabase }) => {
      must(await supabase.rpc("cancel_gift", { p_gift: d.gift, p_reason: d.reason }));
      return "Cancelled.";
    },
  );
}

const ASKED = "Asked. A pastor approves it.";
const why = requiredText("what went wrong", 200);

/** One gift was wrong: the form says what it should have been, the difference is stored. */
export async function correctGift(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    {
      roles: TREASURER,
      schema: z.object({
        id: z.uuid(),
        gift: uuid(),
        amount: amountOrZero,
        total: checkbox,
        reason: why,
      }),
      revalidate,
    },
    async (d, { supabase }) => {
      const gift = rows(await supabase.rpc("gift_list").eq("id", d.gift)).at(0) as Gift | undefined;
      if (!gift) throw new ActionError("This gift was not found.");
      if (gift.now_minor === d.amount) throw new ActionError("That is the amount it has already.");
      must(
        await supabase.rpc("ask_correction", {
          p_id: d.id,
          p_day: orNull<string>(null),
          p_gift: d.gift,
          p_member: orNull<string>(null),
          p_giver: orNull<string>(null),
          p_type: orNull<string>(null),
          p_currency: orNull<string>(null),
          p_amount: d.amount - gift.now_minor,
          p_changes_total: d.total,
          p_reason: d.reason,
        }),
      );
      return ASKED;
    },
  );
}

/** The count of a closed day was wrong. */
export async function correctCount(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    {
      roles: TREASURER,
      schema: z.object({
        id: z.uuid(),
        day: uuid(),
        type: uuid("the type"),
        currency,
        direction: z.enum(["less", "more"], { error: "Choose less or more" }),
        amount,
        reason: why,
      }),
      revalidate,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("ask_correction", {
          p_id: d.id,
          p_day: d.day,
          p_gift: orNull<string>(null),
          p_member: orNull<string>(null),
          p_giver: orNull<string>(null),
          p_type: d.type,
          p_currency: d.currency,
          p_amount: d.direction === "less" ? -d.amount : d.amount,
          p_changes_total: true,
          p_reason: d.reason,
        }),
      );
      return ASKED;
    },
  );
}

/** An envelope that nobody wrote down before the day was closed. */
export async function addForgotten(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    {
      roles: TREASURER,
      schema: z.object({
        id: z.uuid(),
        day: uuid(),
        member: optionalMember,
        giver,
        type: uuid("what it is for"),
        currency,
        amount,
        total: checkbox,
        reason: why,
      }),
      revalidate,
    },
    async (d, { supabase }) => {
      if (!d.member && !d.giver) throw new ActionError("Choose the member, or write a name.");
      must(
        await supabase.rpc("ask_correction", {
          p_id: d.id,
          p_day: d.day,
          p_gift: orNull<string>(null),
          p_member: orNull(d.member),
          p_giver: orNull(d.giver),
          p_type: d.type,
          p_currency: d.currency,
          p_amount: d.amount,
          p_changes_total: d.total,
          p_reason: d.reason,
        }),
      );
      return ASKED;
    },
  );
}

/** Approve, refuse or take back; the database knows who may do which (CHU-09). */
export async function decideCorrection(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    {
      roles: MONEY,
      schema: z.object({ correction: uuid(), approve: checkbox }),
      revalidate,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("decide_correction", {
          p_correction: d.correction,
          p_approve: d.approve,
        }),
      );
      return "Saved.";
    },
  );
}
