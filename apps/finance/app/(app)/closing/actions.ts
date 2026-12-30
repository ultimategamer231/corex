"use server";

import type { FormState } from "@corex/product/form-state";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ActionError, dbMessage, must, runAction, uuid } from "@/lib/action";
import { FieldError, fieldState } from "@/lib/entries";
import { loadClosingWork, monthHref } from "@/lib/closing";
import { passwordKey } from "@/lib/password";
import { MANAGER, type Role } from "@/lib/roles";
import { words } from "@/words";

const W = words.closing;
const E = W.errors;
const month = z.iso.date({ error: E.month }).regex(/-01$/, E.month);
const reason = z.string({ error: E.reason }).trim().min(1, E.reason).max(500);
const password = z.string().max(200).default("");
/** What only the Owner does; the database checks it again. */
const OWNER_ONLY: readonly Role[] = ["owner"];

/** What is wrong with one field is said beside it. */
async function beside(work: () => Promise<string>): Promise<string | FormState> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof FieldError) return fieldState(error);
    throw error;
  }
}

/** FIN-32: closes a month. Each thing that is open needs its reason. */
export async function closeMonth(_p: FormState, formData: FormData): Promise<FormState> {
  const reasons = Object.fromEntries(
    [...formData].flatMap(([name, value]) =>
      name.startsWith("why-") && typeof value === "string" ? [[name.slice(4), value]] : [],
    ),
  );
  let done: string | null = null;
  const result = await runAction(
    formData,
    {
      roles: MANAGER,
      schema: z.object({
        month,
        seen: z.coerce.number().int().min(0),
        looked: z.literal("yes", { error: E.looked }),
      }),
      revalidate: ["/"],
    },
    (d, { supabase }) =>
      beside(async () => {
        const { error } = await supabase.rpc("close_month", {
          p_month: d.month,
          p_seen: d.seen,
          p_reasons: reasons,
        });
        const what = error?.details ?? "";
        if (
          error &&
          /^(bank|cash|device)(:|$)|^(invoices|bills|payroll|days|device_work|values)$/.test(what)
        )
          throw new FieldError(`why-${what}`, E.why);
        if (error) throw new ActionError(dbMessage(error));
        done = `${monthHref(d.month)}?done=closed`;
        return "";
      }),
  );
  if (done && result.status === "success") redirect(done);
  return result;
}

/** FIN-34: an Accountant or Admin asks the Owner. */
export async function askToOpen(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: MANAGER, schema: z.object({ id: uuid(), month, reason }), revalidate: ["/"] },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("ask_to_open", {
          p_id: d.id,
          p_month: d.month,
          p_reason: d.reason,
        }),
      );
      return W.asked;
    },
  );
}

export async function declineToOpen(_p: FormState, formData: FormData): Promise<FormState> {
  let done: string | null = null;
  const result = await runAction(
    formData,
    {
      roles: OWNER_ONLY,
      schema: z.object({ id: uuid(), month, reason: z.string().trim().max(500).default("") }),
      revalidate: ["/"],
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("decline_to_open", { p_id: d.id, p_answer: d.reason }));
      done = `${monthHref(d.month)}?done=declined`;
    },
  );
  if (done && result.status === "success") redirect(done);
  return result;
}

/** FIN-34: only the Owner, with the password once more. */
export async function openMonth(_p: FormState, formData: FormData): Promise<FormState> {
  let done: string | null = null;
  const result = await runAction(
    formData,
    { roles: OWNER_ONLY, schema: z.object({ month, reason, password }), revalidate: ["/"] },
    (d, { supabase, member }) =>
      beside(async () => {
        // Said before the password is tried: a wrong month is no wrong password.
        if ((await loadClosingWork())?.can_open !== d.month) throw new ActionError(W.onlyLast);
        const key = await passwordKey(
          supabase,
          { id: member.userId, password: d.password },
          "open_month",
          d.month,
        );
        must(
          await supabase.rpc("open_month", { p_month: d.month, p_reason: d.reason, p_key: key }),
        );
        done = `${monthHref(d.month)}?done=opened`;
        return "";
      }),
  );
  if (done && result.status === "success") redirect(done);
  return result;
}

/** FIN-36: the last step of a year. */
export async function closeYear(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OWNER_ONLY,
      schema: z.object({
        year: uuid(),
        sure: z.literal("yes", { error: E.sure }),
        password,
      }),
      revalidate: ["/"],
    },
    (d, { supabase, member }) =>
      beside(async () => {
        const key = await passwordKey(
          supabase,
          { id: member.userId, password: d.password },
          "close_year",
          d.year,
        );
        must(await supabase.rpc("close_year", { p_year_id: d.year, p_key: key }));
        return W.yearDone;
      }),
  );
}
