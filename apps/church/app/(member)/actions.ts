"use server";

import { newSecret, secretHash } from "@corex/product/device-secret";
import { fieldErrorsOf } from "@corex/product/errors";
import { amountField, formObject } from "@corex/product/fields";
import type { FormState } from "@corex/product/form-state";
import { closedForGuests } from "@corex/product/subscription";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { enterDemo } from "@/app/(auth)/actions";
import { isoDate, uuid } from "@/lib/action";
import { METHOD } from "@/lib/giving";
import { MAX_MINOR } from "@/lib/giving-form";
import {
  forgetPhone,
  getMe,
  memberDatabase,
  phoneHash,
  rememberPhone,
  withinLimit,
} from "@/lib/my";
import { phoneLabel } from "@/lib/my-page";
import { keyOf } from "@/lib/schemas";

const TOO_MANY: FormState = {
  status: "error",
  message: "Too many tries. Wait a few minutes and try again.",
};
const FAILED: FormState = { status: "error", message: "That did not work. Try again." };
const CLOSED: FormState = {
  status: "error",
  message: "Your page is closed on this phone. Ask the church office for a new link.",
};

/** The office's link, once and within a day (CHU-15). A press, so a preview cannot use it up. */
export async function openLink(_previous: FormState, formData: FormData): Promise<FormState> {
  const stop = await closedForGuests();
  if (stop) return stop;
  if (!(await withinLimit("link", 60))) return TOO_MANY;
  const token = z.string().min(20).max(100).safeParse(formData.get("token"));
  const secret = newSecret();
  const { data, error } = token.success
    ? await memberDatabase().rpc("member_open_link", {
        p_link_hash: secretHash(token.data),
        p_hash: secretHash(secret),
        p_label: phoneLabel((await headers()).get("user-agent") ?? ""),
        p_before: (await phoneHash()) ?? undefined,
      })
    : { data: false, error: null };
  if (error) return FAILED;
  if (!data)
    return {
      status: "error",
      message:
        "This link was already used or is older than a day. Ask the church office for a new one.",
    };
  await rememberPhone(secret);
  redirect("/my?new=1");
}

/** The demo's sample member, for a visitor whose page was closed. */
export async function openSamplePage(): Promise<FormState> {
  return enterDemo("member");
}

/** "I will come", or not. */
export async function answerEvent(_previous: FormState, formData: FormData): Promise<FormState> {
  const stop = await closedForGuests();
  if (stop) return stop;
  const hash = await phoneHash();
  if (!hash) return CLOSED;
  const parsed = z
    .object({ event: z.uuid(), answer: z.enum(["yes", "no"]) })
    .safeParse(formObject(formData));
  if (!parsed.success) return FAILED;
  if (!(await withinLimit("answer", 60, hash))) return TOO_MANY;
  const { data, error } = await memberDatabase().rpc("member_answer", {
    p_hash: hash,
    p_event: parsed.data.event,
    p_answer: parsed.data.answer,
  });
  if (error) return FAILED;
  revalidatePath("/my", "layout");
  return data
    ? { status: "success" }
    : { status: "error", message: "This event is no longer open for answers." };
}

const sentSchema = z.object({
  id: z.uuid(),
  type: uuid("what it is for"),
  currency: z.enum(["LRD", "USD"], { error: "Choose the currency" }),
  amount: amountField("Enter an amount, for example 25.00", { max: MAX_MINOR }),
  method: z.enum(keyOf(METHOD), { error: "Choose how you sent it" }),
  reference: z
    .string()
    .trim()
    .min(4, "Enter the number from the message you got")
    .max(60, "Use at most 60 characters"),
  date: isoDate("the day"),
});

/** "I sent mobile money": it counts once the treasurer has found it (CHU-11). */
export async function sentMoney(_previous: FormState, formData: FormData): Promise<FormState> {
  const stop = await closedForGuests();
  if (stop) return stop;
  const hash = await phoneHash();
  if (!hash) return CLOSED;
  const parsed = sentSchema.safeParse(formObject(formData));
  if (!parsed.success)
    return {
      status: "error",
      message: "Please check the highlighted fields.",
      fieldErrors: fieldErrorsOf(parsed.error.issues),
    };
  if (!(await withinLimit("sent", 30, hash))) return TOO_MANY;
  const d = parsed.data;
  const { error } = await memberDatabase().rpc("member_sent_money", {
    p_hash: hash,
    p_id: d.id,
    p_type: d.type,
    p_currency: d.currency,
    p_amount: d.amount,
    p_method: d.method,
    p_reference: d.reference,
    p_on: d.date,
  });
  // The database's own words are for people; anything else is not.
  if (error) return error.code === "P0001" ? { status: "error", message: error.message } : FAILED;
  revalidatePath("/my", "layout");
  return { status: "success", message: "Thank you. The treasurer checks it, then it counts." };
}

/** One of the member's own phones, this one or a lost one. */
export async function closePhone(_previous: FormState, formData: FormData): Promise<FormState> {
  const [hash, me] = await Promise.all([phoneHash(), getMe()]);
  const phone = z.uuid().safeParse(formData.get("phone"));
  if (!hash || !me || !phone.success) return CLOSED;
  const { error } = await memberDatabase().rpc("member_close_phone", {
    p_hash: hash,
    p_phone: phone.data,
  });
  if (error) return FAILED;
  if (phone.data === me.phone_id) {
    await forgetPhone();
    redirect("/my");
  }
  revalidatePath("/my", "layout");
  return { status: "success", message: "Closed." };
}
