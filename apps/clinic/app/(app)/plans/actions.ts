"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { isoDate, must, requiredText, runAction, uuid } from "@/lib/action";
import { amountText, timeText, toMinor, zonedInstant } from "@/lib/clinic";
import { getSettings } from "@/lib/org";
import { BILLING, CLINICAL, CLINICIAN, FRONT_DESK } from "@/lib/roles";

const PAGES = ["/plans", "/encounters", "/patients", "/billing", "/appointments", "/"];
const DESK = [...FRONT_DESK, ...BILLING];

const LINE = /^treatment_\d{1,2}$/;
const planSchema = z.looseObject({ encounter_id: uuid() }).transform((d, ctx) => {
  const items: { service_id: string; quantity: number; note: string | null }[] = [];
  const issue = (key: string, message: string) =>
    ctx.addIssue({ code: "custom", path: [key], message });
  for (const key of Object.keys(d).filter((k) => LINE.test(k))) {
    const n = key.slice("treatment_".length);
    const id = z.uuid().safeParse(d[key]);
    const times = z.coerce.number().int().min(1).max(60).safeParse(d[`times_${n}`]);
    const note = z.string().trim().max(200).optional().safeParse(d[`note_${n}`]);
    if (!id.success) issue(key, "Choose a treatment");
    if (!times.success) issue(`times_${n}`, "1 to 60");
    if (!note.success) issue(`note_${n}`, "Use at most 200 characters");
    if (id.success && times.success && note.success)
      items.push({ service_id: id.data, quantity: times.data, note: note.data ?? null });
  }
  return { encounter_id: d.encounter_id, items };
});

/** The offer, at the prices of today. Nothing is billed before the patient says yes (CLN-19). */
export async function makePlan(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: CLINICIAN, schema: planSchema, revalidate: PAGES },
    async (d, { supabase }) => {
      must(await supabase.rpc("make_plan", { p_encounter_id: d.encounter_id, p_items: d.items }));
      return "The plan is ready. The front desk asks the patient.";
    },
  );
}

export async function answerPlan(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: FRONT_DESK,
      schema: z.object({ id: uuid(), answer: z.enum(["accepted", "thinking", "declined"]) }),
      revalidate: PAGES,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("answer_plan", { p_plan_id: d.id, p_answer: d.answer }));
      return "Answer saved.";
    },
  );
}

const PART = /^amount_\d{1,2}$/;
const sendSchema = z
  .looseObject({
    id: uuid(),
    currency: z.enum(["USD", "LRD"]),
    pay_how: z.enum(["once", "sessions", "parts"], { error: "Choose how the patient pays" }),
  })
  .transform((d, ctx) => {
    const parts: { due_on: string; amount_minor: number }[] = [];
    if (d.pay_how === "parts")
      for (const key of Object.keys(d).filter((k) => PART.test(k))) {
        const dueKey = key.replace("amount", "due");
        const amount = amountText.safeParse(d[key]);
        const due = isoDate("the date").safeParse(d[dueKey]);
        for (const [path, result] of [
          [key, amount],
          [dueKey, due],
        ] as const)
          if (!result.success)
            ctx.addIssue({
              code: "custom",
              path: [path],
              message: result.error.issues[0]?.message ?? "Check this",
            });
        if (amount.success && due.success)
          parts.push({ due_on: due.data, amount_minor: toMinor(amount.data, d.currency) });
      }
    return { id: d.id, pay_how: d.pay_how, parts };
  });

/** Puts the plan on the cashier's list the way the patient chose. */
export async function sendToCashier(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: DESK, schema: sendSchema, revalidate: PAGES },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("send_plan_to_cashier", {
          p_plan_id: d.id,
          p_pay_how: d.pay_how,
          p_parts: d.pay_how === "parts" ? d.parts : undefined,
        }),
      );
      return "Sent. The cashier sees what is due.";
    },
  );
}

/** For a patient who pays the next session before it. */
export async function sendSession(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: DESK, schema: z.object({ id: uuid() }), revalidate: PAGES },
    async (d, { supabase }) => {
      must(await supabase.rpc("send_session_to_cashier", { p_session_id: d.id }));
      return "Sent to the cashier.";
    },
  );
}

const doneSchema = z.object({ id: uuid(), done: z.enum(["true", "false"]) });

export async function setSessionDone(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: CLINICAL, schema: doneSchema, revalidate: PAGES },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("set_session_done", { p_session_id: d.id, p_done: d.done === "true" }),
      );
    },
  );
}

export async function setPlanProductGiven(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: DESK, schema: doneSchema, revalidate: PAGES },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("set_plan_product_given", {
          p_item_id: d.id,
          p_given: d.done === "true",
        }),
      );
    },
  );
}

const bookSchema = z.object({
  id: uuid(),
  clinician_id: uuid("the doctor"),
  date: isoDate("the date"),
  time: timeText("the time"),
  duration_minutes: z.coerce
    .number({ error: "Enter the length in minutes" })
    .int("Enter whole minutes")
    .min(5, "At least 5 minutes")
    .max(480, "At most 8 hours"),
});

export async function bookSession(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: FRONT_DESK, schema: bookSchema, revalidate: PAGES },
    async (d, { supabase }) => {
      const { timezone } = await getSettings();
      must(
        await supabase.rpc("book_session", {
          p_session_id: d.id,
          p_doctor_id: d.clinician_id,
          p_starts_at: zonedInstant(d.date, d.time, timezone).toISOString(),
          p_minutes: d.duration_minutes,
        }),
      );
      return "Booked.";
    },
  );
}

export async function stopPlan(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: FRONT_DESK,
      schema: z.object({ id: uuid(), reason: requiredText("the reason", 300) }),
      revalidate: PAGES,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("stop_plan", { p_plan_id: d.id, p_reason: d.reason }));
      return "Stopped. Only what the patient received is owed.";
    },
  );
}
