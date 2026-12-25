"use server";

import { newSecret, secretHash } from "@corex/product/device-secret";
import { fieldErrorsOf } from "@corex/product/errors";
import { formObject } from "@corex/product/fields";
import type { FormState } from "@corex/product/form-state";
import { closedForGuests } from "@corex/product/subscription";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  deviceHash,
  forgetDevice,
  getGuest,
  getWelcome,
  guestDatabase,
  rememberDevice,
  withinLimit,
} from "@/lib/guest";
import { personSchema } from "@/lib/schemas";

const TOO_MANY: FormState = {
  status: "error",
  message: "Too many tries from this network. Wait a few minutes and try again.",
};
const FAILED: FormState = { status: "error", message: "That did not work. Try again." };

const text = (value: FormDataEntryValue | null, max: number) =>
  typeof value === "string" ? value.slice(0, max) : "";

/** A new guest. The card opens on this phone; a known number is never opened (LOY-08). */
export async function join(_previous: FormState, formData: FormData): Promise<FormState> {
  const stop = await closedForGuests();
  if (stop) return stop;
  if (await getGuest()) redirect("/me");
  const parsed = personSchema.safeParse(formObject(formData));
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please check the highlighted fields.",
      fieldErrors: fieldErrorsOf(parsed.error.issues),
    };
  }
  if (!(await withinLimit("join", 60))) return TOO_MANY;
  const secret = newSecret();
  const { name, phone, birthday_month, consent } = parsed.data;
  const { options } = await getWelcome();
  const { data, error } = await guestDatabase().rpc("guest_join", {
    p_name: name,
    p_phone: phone,
    // The database takes null for "not said"; the generated types do not know that.
    p_birthday_month: birthday_month as number,
    p_consent: consent,
    p_table_code: text(formData.get("place"), 20),
    p_friend_code: options.invitations ? text(formData.get("friend"), 20) : "",
    p_token_hash: secretHash(secret),
  });
  if (error) return FAILED;
  if (!data) {
    return {
      status: "error",
      message:
        "This number already has a card here. Ask a staff member to open it on this phone: it takes a few seconds.",
      fieldErrors: { phone: "Already has a card" },
    };
  }
  await rememberDevice(secret);
  redirect("/me?new=1");
}

/** Opens a card on this phone with the code a staff member showed (ten minutes, once). */
export async function openLink(_previous: FormState, formData: FormData): Promise<FormState> {
  const stop = await closedForGuests();
  if (stop) return stop;
  if (!(await withinLimit("link", 40))) return TOO_MANY;
  const secret = newSecret();
  const { data, error } = await guestDatabase().rpc("guest_open_link", {
    p_link_hash: secretHash(text(formData.get("token"), 100)),
    p_token_hash: secretHash(secret),
  });
  if (error) return FAILED;
  if (!data) {
    return {
      status: "error",
      message: "This code was already used or is too old. Ask for a new one.",
    };
  }
  await rememberDevice(secret);
  redirect("/me");
}

/** Yes or no to messages, from the guest's own page (LOY-09). */
export async function setMessages(_previous: FormState, formData: FormData): Promise<FormState> {
  const device = await deviceHash();
  if (!device) return FAILED;
  const consent = formData.get("consent") === "yes";
  const { error } = await guestDatabase().rpc("guest_consent", {
    p_token_hash: device,
    p_consent: consent,
  });
  if (error) return FAILED;
  revalidatePath("/me", "layout");
  return {
    status: "success",
    message: consent ? "You will get messages about your rewards." : "You will get no messages.",
  };
}

export async function leaveDevice(): Promise<void> {
  await forgetDevice();
  redirect("/me");
}

/** The "stop messages" link of a text message (LOY-09). */
export async function stopMessages(_previous: FormState, formData: FormData): Promise<FormState> {
  if (!(await withinLimit("stop", 40))) return TOO_MANY;
  const token = text(formData.get("token"), 40);
  const { data, error } = await guestDatabase().rpc("guest_stop_messages", { p_stop_token: token });
  if (error || !data) return { status: "error", message: "This link does not work any more." };
  return { status: "success", message: "Done. You will not get messages from us again." };
}

const ratingSchema = z.object({
  stars: z.coerce.number({ error: "Choose the stars" }).int().min(1, "Choose the stars").max(5),
  comment: z.string().trim().max(1000).default(""),
});

/** One rating a day; the last one counts. */
export async function rate(_previous: FormState, formData: FormData): Promise<FormState> {
  const stop = await closedForGuests();
  if (stop) return stop;
  const device = await deviceHash();
  if (!device) return FAILED;
  const parsed = ratingSchema.safeParse(formObject(formData));
  if (!parsed.success) {
    return { status: "error", message: "Press one to five stars first." };
  }
  if (!(await withinLimit("rate", 120))) return TOO_MANY;
  const { data, error } = await guestDatabase().rpc("guest_rate", {
    p_token_hash: device,
    p_stars: parsed.data.stars,
    p_comment: parsed.data.comment,
  });
  if (error || !data) return FAILED;
  revalidatePath("/me", "layout");
  return { status: "success", message: "Thank you. The owner has your rating." };
}
