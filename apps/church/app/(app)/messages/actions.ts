"use server";

import type { FormState } from "@corex/product/form-state";
import { rows } from "@corex/product/queries";
import { smsSender } from "@corex/product/sms";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ActionError, must, orNull, requiredText, runAction, uuid } from "@/lib/action";
import { branchFor } from "@/lib/branch-for";
import { getBranches } from "@/lib/branches";
import {
  type DueRow,
  isTextKind,
  LIST_KINDS,
  listHref,
  TEXT_KINDS,
  unknownIn,
} from "@/lib/messages";
import { dueQuery, PER_PRESS, sendText, sendTexts, wordingFor } from "@/lib/messages-data";
import { COUNTERS, OFFICE } from "@/lib/roles";
import { checkbox } from "@/lib/schemas";

// The database decides who may send which kind (CHU-06).
const revalidate = ["/"];
const reference = z
  .literal("")
  .transform(() => null)
  .or(z.uuid());
const personSchema = z.object({ kind: z.enum(LIST_KINDS), ref: reference, person: uuid() });

/** Notes that a message was opened in WhatsApp, or skipped. */
export async function logMessage(formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: COUNTERS,
      schema: personSchema.extend({
        body: requiredText("the message", 1200),
        status: z.enum(["sent", "skipped"]),
      }),
      revalidate,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("log_message", {
          p_kind: d.kind,
          p_ref: orNull(d.ref),
          p_person: d.person,
          p_channel: "whatsapp",
          p_body: d.body,
          p_status: d.status,
        }),
      );
      return d.status === "sent"
        ? "Noted as sent. If you did not send it, put it back under Sent."
        : "Skipped.";
    },
  );
}

/** Somebody answered that they want no messages (CHU-17). */
export async function stopPerson(formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: COUNTERS, schema: personSchema, revalidate },
    async (d, { supabase }) => {
      must(await supabase.rpc("stop_person", { p_kind: d.kind, p_person: d.person }));
      return "They get no more messages. For a member, the office can change that on their page.";
    },
  );
}

const connected = () => {
  const sender = smsSender();
  if (!sender) throw new ActionError("SMS is not connected.");
  return sender;
};

/** Sends one text message through the church's own account. */
export async function textPerson(formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: COUNTERS, schema: personSchema, revalidate, demoBlocked: true },
    async (d, { supabase }) => {
      const sender = connected();
      // A pledge is found by its own id, not by its campaign.
      const list = dueQuery(supabase, d.kind, d.kind === "pledge" ? null : d.ref, undefined);
      const wording = await wordingFor(supabase, d.kind, d.ref);
      const row = rows(await list.eq("person_id", d.person)).find((r) => r.ref_id === d.ref);
      const result =
        row && wording ? await sendText(supabase, sender, d.kind, row as DueRow, wording) : null;
      if (!result) throw new ActionError("This message was already sent.");
      if (result === "failed")
        throw new ActionError("The SMS provider did not accept this message. Try WhatsApp.");
      return "Text message sent.";
    },
  );
}

/** Sends the whole list as text messages, up to 200 with one press. */
export async function textAll(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: COUNTERS,
      schema: z.object({ kind: z.enum(LIST_KINDS), ref: reference }),
      revalidate,
      demoBlocked: true,
    },
    async (d, { supabase }) => {
      const sender = connected();
      const { current } = await getBranches();
      const [wording, due] = await Promise.all([
        wordingFor(supabase, d.kind, d.ref),
        dueQuery(supabase, d.kind, d.ref, current?.id).range(0, PER_PRESS - 1),
      ]);
      const people = rows(due) as DueRow[];
      if (!wording || people.length === 0) throw new ActionError("Nobody is left on this list.");
      const { sent, failed } = await sendTexts(supabase, sender, d.kind, people, wording);
      if (sent === 0)
        throw new ActionError(
          "The SMS provider accepted none of these messages. Check the balance of your SMS account.",
        );
      const left = (due.count ?? people.length) - sent;
      return [
        `${sent} text ${sent === 1 ? "message" : "messages"} sent.`,
        failed > 0 ? `${failed} not accepted by the provider.` : "",
        left > 0 ? `${left} still on the list.` : "",
      ]
        .filter(Boolean)
        .join(" ");
    },
  );
}

export async function putBack(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: COUNTERS, schema: z.object({ id: uuid() }), revalidate },
    async ({ id }, { supabase }) => {
      must(await supabase.rpc("put_message_back", { p_message: id }));
      return "It is on the list again.";
    },
  );
}

/** The church's own words for one kind of message. */
export async function saveText(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: COUNTERS,
      schema: z
        .object({
          kind: z.enum(TEXT_KINDS),
          body: requiredText("the message", 600),
          active: checkbox,
        })
        .superRefine((d, ctx) => {
          const word = isTextKind(d.kind) ? unknownIn(d.kind, d.body) : null;
          if (word)
            ctx.addIssue({
              code: "custom",
              path: ["body"],
              message: `${word} is not a word that can be filled in here`,
            });
        }),
      revalidate,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("save_message_text", {
          p_kind: d.kind,
          p_body: d.body,
          p_active: d.active,
        }),
      );
      return "Saved.";
    },
  );
}

/** A message somebody writes, for everybody or one department. */
export async function saveBroadcast(_previous: FormState, formData: FormData): Promise<FormState> {
  let made = "";
  const result = await runAction(
    formData,
    {
      roles: OFFICE,
      schema: z
        .object({
          id: z.uuid(),
          is_new: checkbox,
          branch: z.uuid({ error: "Choose a branch" }).optional(),
          department: z.uuid().or(z.literal("")).optional(),
          name: requiredText("a short name", 60),
          body: requiredText("the message", 600),
        })
        .superRefine((d, ctx) => {
          const word = unknownIn("broadcast", d.body);
          if (word)
            ctx.addIssue({
              code: "custom",
              path: ["body"],
              message: `${word} is not a word that can be filled in here`,
            });
        }),
      revalidate,
    },
    async (d, { supabase }) => {
      let branch = orNull<string>(undefined);
      if (d.is_new) {
        // A department already says which branch.
        const own = d.department
          ? await supabase
              .from("departments")
              .select("branch_id")
              .eq("id", d.department)
              .maybeSingle()
              .then(rows)
          : null;
        branch = own?.branch_id ?? (await branchFor(d.branch));
      }
      must(
        await supabase.rpc("save_broadcast", {
          p_id: d.id,
          p_branch: branch,
          p_department: orNull(d.department || null) as string,
          p_name: d.name,
          p_body: d.body,
        }),
      );
      if (d.is_new) made = d.id;
      return "Saved.";
    },
  );
  if (made) redirect(listHref("broadcast", made));
  return result;
}

export async function closeBroadcast(_previous: FormState, formData: FormData): Promise<FormState> {
  const result = await runAction(
    formData,
    { roles: OFFICE, schema: z.object({ id: uuid() }), revalidate },
    async (d, { supabase }) => {
      must(await supabase.rpc("close_broadcast", { p_id: d.id }));
    },
  );
  if (result.status === "success") redirect("/messages");
  return result;
}
