"use server";

import { todayIso } from "@corex/product/format";
import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { ActionError, dbMessage, must, requiredText, runAction, uuid } from "@/lib/action";
import type { DueMessage } from "@/lib/messages";
import { MESSAGE_KINDS, readOptions } from "@/lib/options";
import { getSettings } from "@/lib/org";
import { MANAGER } from "@/lib/roles";
import { smsSender } from "@corex/product/sms";
import { getAdminSupabase } from "@/lib/supabase";
import { businessOf, sendText } from "@/lib/texts";

const messageSchema = z.object({
  guest_id: uuid(),
  kind: z.enum(MESSAGE_KINDS),
  reward_id: z.union([z.uuid(), z.literal("")]).transform((v) => v || null),
});

const loggedSchema = messageSchema.extend({
  body: requiredText("the message", 1000),
  status: z.enum(["sent", "skipped"]),
});

/** Notes that a message was opened in WhatsApp, or skipped (LOY-09). */
export async function logMessage(formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: MANAGER, schema: loggedSchema, revalidate: ["/messages"] },
    async (d, { supabase }) => {
      const { error } = await supabase.rpc("log_message", {
        p_guest: d.guest_id,
        p_kind: d.kind,
        // The database takes null here; the generated types do not know that.
        p_reward: d.reward_id as string,
        p_body: d.body,
        p_status: d.status,
      });
      if (error) throw new ActionError(dbMessage(error));
      return d.status === "sent"
        ? "Noted as sent. If you did not send it, put it back under Sent."
        : "Skipped.";
    },
  );
}

/** Sends one message now through the client's own SMS account. */
export async function textGuest(formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: MANAGER, schema: messageSchema, revalidate: ["/messages"], demoBlocked: true },
    async (d, { supabase, member }) => {
      const sender = smsSender();
      if (!sender) throw new ActionError("SMS is not connected.");
      const settings = await getSettings();
      const row = must(await supabase.rpc("messages_due")).find(
        (r) => r.guest_id === d.guest_id && r.kind === d.kind && r.reward_id === d.reward_id,
      );
      const result = row
        ? await sendText(
            getAdminSupabase(),
            sender,
            row as DueMessage,
            businessOf(settings, readOptions(settings.config), todayIso(settings.timezone)),
            member.userId,
          )
        : null;
      if (!result) throw new ActionError("This message was already sent.");
      if (result === "failed")
        throw new ActionError("The SMS provider did not accept this message. Try WhatsApp.");
      return "Text message sent.";
    },
  );
}

export async function putBack(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: MANAGER, schema: z.object({ id: uuid() }), revalidate: ["/messages"] },
    async ({ id }, { supabase }) => {
      const { error } = await supabase.rpc("put_message_back", { p_message: id });
      if (error) throw new ActionError(dbMessage(error));
      return "It is on the list again.";
    },
  );
}
