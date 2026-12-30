"use server";

import type { FormState } from "@corex/product/form-state";
import { appAddress } from "@corex/product/address";
import { rows } from "@corex/product/queries";
import { z } from "zod";
import { ActionError, must, runAction, uuid } from "@/lib/action";
import { deliverOne } from "@/lib/deliver";
import { demoInstance } from "@/lib/demo";
import { DOCUMENTS } from "@/lib/document";
import { canEmail } from "@/lib/mail";
import { RECORDERS } from "@/lib/roles";
import type { FinanceDb } from "@/lib/supabase";
import { words } from "@/words";

const W = words.selling;
const E = W.errors;

const messageSchema = z.object({
  id: uuid(),
  document: uuid(),
  kind: z.enum(DOCUMENTS),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  words: z.string({ error: E.words }).trim().min(1, E.words).max(4000),
  reminder: z
    .string()
    .optional()
    .transform((v) => v === "yes"),
  step: z.uuid().optional(),
});
type Message = z.output<typeof messageSchema>;
const write = async (
  db: FinanceDb,
  d: Message,
  how: { channel: "email" | "whatsapp"; to: string; subject?: string },
) =>
  must(
    await db.rpc("write_message", {
      p_id: d.id,
      p: {
        kind: d.kind,
        document: d.document,
        params: d.kind === "statement" ? { from: d.from, to: d.to } : {},
        words: d.words,
        reminder: d.reminder,
        step: d.step,
        ...how,
      },
    }),
  );

/** Hands a waiting email over now, and says how it went. */
async function sendNow(db: FinanceDb, id: string): Promise<string> {
  if (demoInstance()) throw new ActionError(W.sendDemo);
  if (!canEmail()) throw new ActionError(W.problems.setup);
  const problem = await deliverOne(await appAddress(), id);
  const now = await db
    .from("messages")
    .select("state, to_address")
    .eq("id", id)
    .maybeSingle()
    .then(rows);
  // The answer of the first try got lost, and this is the second one.
  if (now?.state === "sent") return W.emailSent(now.to_address);
  throw new ActionError(problem ?? W.problems.limit);
}

/** Sends a document by email, and waits until the email service has it. */
export async function sendEmail(_p: FormState, form: FormData): Promise<FormState> {
  const schema = messageSchema.extend({
    email: z.email({ error: E.email }).max(254),
    subject: z.string({ error: E.subject }).trim().min(1, E.subject).max(200),
  });
  return runAction(
    form,
    { roles: RECORDERS, schema, revalidate: ["/invoices"] },
    async (d, { supabase }) => {
      if (demoInstance()) throw new ActionError(W.sendDemo);
      if (!canEmail()) throw new ActionError(W.problems.setup);
      await write(supabase, d, { channel: "email", to: d.email, subject: d.subject });
      return sendNow(supabase, d.id);
    },
  );
}

/** Somebody opened WhatsApp with a message. The secret of the link is not kept with it. */
export async function noteWhatsapp(_p: FormState, form: FormData): Promise<FormState> {
  const schema = messageSchema.extend({ phone: z.string().max(30).optional() });
  return runAction(
    form,
    { roles: RECORDERS, schema, revalidate: ["/invoices"] },
    async (d, { supabase }) => {
      const kept = d.words.replace(/https?:\/\/\S+\/d\/\S+/g, "").trim();
      await write(
        supabase,
        { ...d, words: kept || W.links },
        { channel: "whatsapp", to: d.phone ?? "" },
      );
    },
  );
}

export async function sendAgain(_p: FormState, form: FormData): Promise<FormState> {
  const schema = z.object({ id: uuid(), email: z.email({ error: E.email }).max(254) });
  return runAction(
    form,
    { roles: RECORDERS, schema, revalidate: ["/"] },
    async (d, { supabase }) => {
      must(await supabase.rpc("retry_message", { p_id: d.id, p_to: d.email }));
      return sendNow(supabase, d.id);
    },
  );
}

export async function forgetMessage(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    { roles: RECORDERS, schema: z.object({ id: uuid() }), revalidate: ["/"] },
    async ({ id }, { supabase }) => {
      must(await supabase.rpc("forget_message", { p_id: id }));
      return W.tidied;
    },
  );
}
