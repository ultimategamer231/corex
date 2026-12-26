"use server";

import type { FormState } from "@corex/product/form-state";
import { smsSender } from "@corex/product/sms";
import { z } from "zod";
import { ActionError, must, requiredText, runAction } from "@/lib/action";
import { demoInstance } from "@/lib/demo";
import { KIND, KINDS, type MessageKind, unknownIn } from "@/lib/messages";
import { writeMessages } from "@/lib/messages-data";
import { DESK, OFFICE } from "@/lib/roles";
import { checkbox } from "@/lib/schemas";

// The database decides who gets a message and what it may never say (HOT-19).
const ALL_PAGES = ["/"];
const messageSchema = z.object({
  kind: z.enum(KINDS),
  ref: z.uuid(),
  body: requiredText("the message", 1200),
  /** Pressed on the page of the booking or the bill. */
  hand: checkbox,
});

/** In the demo everybody sees what others sent, so nobody's own words are kept. */
async function wordsOf(d: { kind: MessageKind; ref: string; body: string }) {
  if (!demoInstance()) return d.body;
  const [standard] = await writeMessages([d]);
  if (!standard) throw new ActionError("This message is no longer needed.");
  return standard.text;
}

/** Writes down that a message was sent in WhatsApp, or skipped. */
export async function logMessage(formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: DESK,
      schema: messageSchema.extend({ status: z.enum(["sent", "skipped"]) }),
      revalidate: ALL_PAGES,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("log_message", {
          p_kind: d.kind,
          p_ref: d.ref,
          p_channel: "whatsapp",
          p_body: await wordsOf(d),
          p_status: d.status,
          p_by_hand: d.hand,
        }),
      );
      return d.status === "sent" ? "Written down as sent." : "Skipped.";
    },
  );
}

/** Sends one text message through the hotel's own account. */
export async function sendSms(formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: DESK, schema: messageSchema, revalidate: ALL_PAGES, demoBlocked: true },
    async (d, { supabase }) => {
      const sender = smsSender();
      if (!sender) throw new ActionError("SMS is not connected.");
      const [message] = await writeMessages([d]);
      if (!message?.number) throw new ActionError("This guest gets no messages.");
      // Written down first: if this stops halfway, somebody misses one message and never gets
      // it twice.
      const id = must(
        await supabase.rpc("log_message", {
          p_kind: d.kind,
          p_ref: d.ref,
          p_channel: "sms",
          p_body: d.body,
          p_status: "sent",
          p_by_hand: d.hand,
        }),
      );
      if ((await sender.send(`+${message.number}`, d.body)) === "failed") {
        must(await supabase.rpc("message_failed", { p_id: id }));
        throw new ActionError("The SMS provider did not accept this message. Try WhatsApp.");
      }
      return "Text message sent.";
    },
  );
}

export async function putBack(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: DESK, schema: z.object({ id: z.uuid() }), revalidate: ALL_PAGES },
    async ({ id }, { supabase }) => {
      must(await supabase.rpc("put_message_back", { p_id: id }));
      return "It is on the list again.";
    },
  );
}

/** "Please do not write to me." */
export async function stopMessages(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: DESK, schema: z.object({ guest: z.uuid() }), revalidate: ALL_PAGES },
    async ({ guest }, { supabase }) => {
      must(await supabase.rpc("stop_messages", { p_guest: guest }));
      return "This guest gets no more messages.";
    },
  );
}

/** The hotel's own words for one kind of message. */
export async function saveText(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OFFICE,
      schema: z
        .object({
          kind: z.enum(KINDS),
          body: requiredText("the message", 600),
          active: checkbox,
        })
        .superRefine((d, ctx) => {
          const word = unknownIn(d.kind, d.body);
          if (word)
            ctx.addIssue({
              code: "custom",
              path: ["body"],
              message: `${word} cannot be filled in here. Use the words under the field.`,
            });
        }),
      revalidate: ALL_PAGES,
      demoBlocked: true,
    },
    async (d, { supabase }) => {
      // Unchanged words stay the standard text, also when Corex improves it.
      const own = d.body.replace(/\r\n/g, "\n") === KIND[d.kind].text ? "" : d.body;
      must(
        await supabase.rpc("save_message_text", {
          p_kind: d.kind,
          p_body: own,
          p_active: d.active,
        }),
      );
      return "Saved.";
    },
  );
}
