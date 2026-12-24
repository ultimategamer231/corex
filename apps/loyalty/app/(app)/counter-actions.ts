"use server";

import { secretHash } from "@corex/product/device-secret";
import { randomBytes } from "node:crypto";
import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { ActionError, must, runAction, uuid } from "@/lib/action";
import { appAddress } from "@corex/product/address";
import { lookupText } from "@/lib/codes";
import { findGuest, type Found, type SavedVisit, savedMessage } from "@/lib/counter";
import type { Snapshot } from "@/lib/card";
import { readOptions } from "@/lib/options";
import { getSettings } from "@/lib/org";
import { STAFF } from "@/lib/roles";
import { personSchema, visitSchema } from "@/lib/schemas";
import { memberHas, getSession } from "@/lib/session";

export type LookUp = { found: Found } | { message: string };

const NOT_FOUND = "No guest has this code or number. Check it with the guest.";

/** Finds one guest by the exact code or full phone number (LOY-11). */
export async function lookUp(typed: string): Promise<LookUp> {
  const { supabase, member } = await getSession();
  if (!memberHas(member, STAFF)) return { message: "Your role cannot do this." };
  const text = lookupText(String(typed).slice(0, 40));
  if (!text) return { message: "Enter a code like MK-7K24, or a full phone number." };
  const found = await findGuest(supabase, text);
  return found ? { found } : { message: NOT_FOUND };
}

/** One visit: the stamp, the bill, and the reward used on it. */
export async function saveVisit(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: STAFF, schema: visitSchema, revalidate: ["/"] },
    async ({ id, guest_id, bill, reward_id }, { supabase }) => {
      const saved = must(
        await supabase.rpc("record_visit", {
          p_id: id,
          p_guest: guest_id,
          p_bill_minor: bill,
          p_reward: reward_id ?? undefined,
        }),
      ) as unknown as SavedVisit;
      const guest = must(
        await supabase.rpc("staff_guest", { p_guest: guest_id }),
      ) as unknown as Snapshot;
      const settings = await getSettings();
      const { words } = readOptions(settings.config);
      // The steps of the card this visit was on; after a full card a new one may differ.
      return savedMessage(saved, guest, settings.baseCurrency, words);
    },
  );
}

/** A free item, given without a new stamp. */
export async function giveItem(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: STAFF, schema: z.object({ reward_id: uuid("a reward") }), revalidate: ["/"] },
    async ({ reward_id }, { supabase }) => {
      const { error } = await supabase.rpc("use_reward", { p_reward: reward_id });
      if (error) throw new ActionError(error.message);
      return "Given. The code cannot be used again.";
    },
  );
}

export async function cancelVisit(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: STAFF,
      schema: z.object({
        id: uuid("a stamp"),
        reason: z.string().trim().min(1, "Say why").max(300),
      }),
      revalidate: ["/"],
    },
    async ({ id, reason }, { supabase }) => {
      const { error } = await supabase.rpc("void_visit", { p_visit: id, p_reason: reason });
      if (error) throw new ActionError(error.message);
      return "The stamp is cancelled.";
    },
  );
}

export async function addGuest(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: STAFF, schema: personSchema, revalidate: ["/"] },
    async ({ name, phone, birthday_month, consent }, { supabase }) => {
      const id = must(
        await supabase.rpc("add_guest", {
          p_name: name,
          p_phone: phone,
          p_birthday_month: birthday_month ?? undefined,
          p_consent: consent,
        }),
      );
      const guest = must(await supabase.rpc("staff_guest", { p_guest: id })) as unknown as Snapshot;
      return { status: "success", message: `${name} is added. Their code is ${guest.code}.` };
    },
  );
}

/** The address to show as a QR code: opens this guest's card on the phone that scans it. */
export async function makeGuestLink(
  guestId: string,
): Promise<{ url: string } | { message: string }> {
  const form = new FormData();
  form.set("guest", String(guestId));
  const token = randomBytes(24).toString("base64url");
  const result = await runAction(
    form,
    { roles: STAFF, schema: z.object({ guest: uuid("a guest") }) },
    async ({ guest }, { supabase }) => {
      const { error } = await supabase.rpc("create_guest_link", {
        p_guest: guest,
        p_token_hash: secretHash(token),
      });
      if (error) throw new ActionError(error.message);
    },
  );
  if (result.status !== "success") return { message: result.message ?? "That did not work." };
  return { url: `${await appAddress()}/link/${token}` };
}
