"use server";

import { fieldErrorsOf } from "@corex/product/errors";
import { formObject, optionalText } from "@corex/product/fields";
import type { FormState } from "@corex/product/form-state";
import { closedForGuests } from "@corex/product/subscription";
import { cookies } from "next/headers";
import { z } from "zod";
import { demoInstance } from "@/lib/demo";
import { linkedDocument, linkHash } from "@/lib/guest-link";
import { PAY_METHODS } from "@/lib/sale-schema";
import { getAdminSupabase } from "@/lib/supabase";
import { words } from "@/words";

const W = words.guest;
const message = z.object({
  token: z.string().max(80),
  method: z.enum(PAY_METHODS, { error: W.method }),
  reference: optionalText.pipe(z.string().max(120).nullable()),
  note: optionalText.pipe(z.string().max(500).nullable()),
});

/** "I have paid": a message to the business. It never books anything (FIN-27). */
export async function sayPaid(_previous: FormState, form: FormData): Promise<FormState> {
  const stop = await closedForGuests();
  if (stop) return stop;
  const read = message.safeParse(formObject(form));
  if (!read.success)
    return { status: "error", message: W.check, fieldErrors: fieldErrorsOf(read.error.issues) };
  if (demoInstance()) return { status: "success", message: W.demo };
  const { token, method, reference, note } = read.data;
  const [hash, doc] = [linkHash(token), await linkedDocument(token)];
  if (!hash || !doc) return { status: "error", message: W.goneShort };
  const { data, error } = await getAdminSupabase().rpc("leave_paid_message", {
    p_token_hash: hash,
    p_method: method,
    p_reference: reference ?? "",
    p_note: note ?? "",
  });
  if (error || data === "gone") return { status: "error", message: W.goneShort };
  if (data === "enough") return { status: "error", message: W.tooMany };
  return {
    status: "success",
    message: data === "paid" ? W.paid : W.sent(doc.paper.seller.name),
  };
}

/**
 * The page was opened by a person. Called by the page itself, so the preview that WhatsApp makes
 * of a link does not count, and nobody who is signed in here counts either.
 */
export async function opened(token: string): Promise<void> {
  const hash = typeof token === "string" ? linkHash(token) : null;
  const office = (await cookies()).getAll().some((c) => c.name.startsWith("sb-"));
  if (hash && !office && !demoInstance())
    await getAdminSupabase().rpc("link_seen", { p_token_hash: hash });
}
