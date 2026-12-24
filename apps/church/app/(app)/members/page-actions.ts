"use server";

// The link that opens a member's own page on their phone (docs/church-plan.md, CHU-15), and
// giving on it, which only the treasurer opens (CHU-16).
import { whatsappLink, whatsappNumber } from "@corex/core/phone";
import { appAddress } from "@corex/product/address";
import { newSecret, secretHash } from "@corex/product/device-secret";
import type { FormState } from "@corex/product/form-state";
import { rows } from "@corex/product/queries";
import { smsSender } from "@corex/product/sms";
import { z } from "zod";
import { ActionError, must, requiredText, runAction, uuid } from "@/lib/action";
import { demoInstance } from "@/lib/demo";
import { getSettings } from "@/lib/org";
import { COUNTERS, OFFICE, TREASURER } from "@/lib/roles";
import type { ChurchDb } from "@/lib/supabase";

const member = uuid("a member");
const phone = uuid("a phone");
const revalidate = ["/members", "/giving"];

/** Makes a link; the one before it stops working. */
async function makeLink(supabase: ChurchDb, id: string, address: string) {
  const [settings, found] = await Promise.all([
    getSettings(),
    supabase.from("members").select("first_name, phone").eq("id", id).maybeSingle().then(rows),
  ]);
  if (!found) throw new ActionError("This member was not found.");
  const token = newSecret();
  const mayMessage = must(
    await supabase.rpc("create_member_link", { p_member: id, p_token_hash: secretHash(token) }),
  );
  const url = `${address}/link/${token}`;
  return {
    /** Null when the member has none or asked for no messages (CHU-17). */
    phone: mayMessage ? found.phone : null,
    url,
    text: `Good day ${found.first_name}. This link opens your own page of ${settings.orgName} on your phone: your card, events and the Bible. It works once, until tomorrow. Please do not pass it on.\n${url}`,
  };
}

export type MemberLink = {
  url: string;
  /** Opens WhatsApp with the message ready; null without a number to write to, and in the demo. */
  whatsapp: string | null;
  sms: boolean;
};

export async function makeMemberLink(id: string): Promise<MemberLink | { message: string }> {
  const form = new FormData();
  form.set("member", String(id));
  let made: MemberLink | null = null;
  const result = await runAction(
    form,
    { roles: OFFICE, schema: z.object({ member }), revalidate },
    async (d, { supabase }) => {
      const link = await makeLink(supabase, d.member, await appAddress());
      const own = demoInstance() ? null : whatsappNumber(link.phone);
      made = {
        url: link.url,
        whatsapp: own ? whatsappLink(own, link.text) : null,
        sms: Boolean(own && smsSender()),
      };
    },
  );
  return made ?? { message: result.message ?? "That did not work." };
}

/** A new link as a text message, through the church's own account. */
export async function textMemberLink(_previous: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    { roles: OFFICE, schema: z.object({ member }), revalidate, demoBlocked: true },
    async (d, { supabase }) => {
      const sender = smsSender();
      if (!sender) throw new ActionError("No SMS account is connected.");
      const link = await makeLink(supabase, d.member, sender.address);
      if (!link.phone)
        throw new ActionError("This member has no phone number, or wants no messages.");
      if ((await sender.send(link.phone, link.text)) === "failed")
        throw new ActionError("The SMS provider did not accept this message. Try WhatsApp.");
      return "Text message sent.";
    },
  );
}

export async function closeMemberPhone(_previous: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    { roles: COUNTERS, schema: z.object({ phone }), revalidate },
    async (d, { supabase }) => {
      must(await supabase.rpc("close_member_phone", { p_phone: d.phone }));
      return "Closed.";
    },
  );
}

/** With the number the member reads out, next to the treasurer. */
export async function openMemberGiving(_previous: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    {
      roles: TREASURER,
      schema: z.object({ member, code: requiredText("the six numbers", 10) }),
      revalidate,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("open_member_giving", { p_member: d.member, p_code: d.code }));
      return "Giving is open on that phone.";
    },
  );
}

export async function closeMemberGiving(_previous: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    { roles: TREASURER, schema: z.object({ phone }), revalidate },
    async (d, { supabase }) => {
      must(await supabase.rpc("close_member_giving", { p_phone: d.phone }));
      return "Giving is closed on that phone.";
    },
  );
}
