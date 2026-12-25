"use server";

import { amountField } from "@corex/product/fields";
import type { FormState } from "@corex/product/form-state";
import { redirect } from "next/navigation";
import { z } from "zod";
import { must, optionalText, orNull, requiredText, runAction } from "@/lib/action";
import { CURRENCY_NAMES, METHODS } from "@/lib/money";
import { DESK, OFFICE } from "@/lib/roles";
import { checkbox, keyOf, whole } from "@/lib/schemas";

const ALL_PAGES = ["/"];
const amount = amountField("Enter an amount, for example 45", { max: 10_000_000_000n });
const why = requiredText("why", 300);

const paySchema = z.object({
  id: z.uuid(),
  bill: z.uuid(),
  /** The room that is being checked out: the page to go back to. */
  leaving: z.uuid().optional(),
  method: z.enum(keyOf(METHODS)),
  currency: z.enum(keyOf(CURRENCY_NAMES)),
  amount,
  reference: optionalText,
  seen: checkbox,
});

export async function takePayment(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: DESK, schema: paySchema, revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      const receipt = must(
        await supabase.rpc("take_payment", {
          p_id: d.id,
          p_bill: d.bill,
          p_method: d.method,
          p_currency: d.currency,
          p_amount: d.amount,
          p_reference: orNull(d.reference),
          p_seen: d.seen,
        }),
      );
      redirect(
        d.leaving ? `/check-out/${d.leaving}?paid=${receipt}` : `/bills/${d.bill}?paid=${receipt}`,
      );
    },
  );
}

export async function checkPayment(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: DESK,
      schema: z.object({ id: z.uuid(), found: checkbox }),
      revalidate: ALL_PAGES,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("check_payment", { p_id: d.id, p_found: d.found }));
      return d.found ? "Found. It counts on the bill now." : "Written down. It does not count.";
    },
  );
}

export async function correctPayment(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OFFICE,
      schema: z.object({ id: z.uuid(), reason: why }),
      revalidate: ALL_PAGES,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("correct_payment", { p_id: d.id, p_reason: d.reason }));
      return "Taken back. Both lines stay on the bill.";
    },
  );
}

export async function setRate(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OFFICE,
      schema: z.object({
        rate: z.coerce
          .number({ error: "Enter the rate, for example 190" })
          .min(1, "Enter the rate, for example 190")
          .max(100_000, "Enter the rate, for example 190"),
      }),
      revalidate: ALL_PAGES,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("set_rate", { p_rate: d.rate }));
      return "Saved. New payments use this rate.";
    },
  );
}

const extraSchema = z
  .object({
    bill: z.uuid(),
    extra: z.uuid().optional().or(z.literal("")),
    count: whole("how many", 1, 999),
    what: optionalText,
    amount: z
      .string()
      .optional()
      .transform((v) => v?.trim() || null)
      .pipe(z.union([z.null(), amountField("Enter an amount, for example 45")])),
  })
  .refine((d) => d.extra || d.what, { path: ["what"], message: "Write down what it is" })
  .refine((d) => d.extra || d.amount, { path: ["amount"], message: "Enter the amount" });

export async function addExtra(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: DESK, schema: extraSchema, revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("add_extra", {
          p_id: crypto.randomUUID(),
          p_bill: d.bill,
          p_extra: orNull(d.extra || null),
          p_count: d.count,
          p_what: orNull(d.what),
          p_amount: orNull(d.amount),
        }),
      );
      return "It is on the bill.";
    },
  );
}

export async function giveDiscount(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: DESK,
      schema: z.object({ bill: z.uuid(), amount, reason: why }),
      revalidate: ALL_PAGES,
    },
    async (d, { supabase }) => {
      const done = must(
        await supabase.rpc("give_discount", {
          p_id: crypto.randomUUID(),
          p_bill: d.bill,
          p_amount: d.amount,
          p_reason: d.reason,
        }),
      );
      return done === "given"
        ? "The discount is on the bill."
        : "That is more than you can give alone. The office was asked.";
    },
  );
}

export async function cancelLine(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: DESK,
      schema: z.object({ id: z.uuid(), reason: why }),
      revalidate: ALL_PAGES,
    },
    async (d, { supabase }) => {
      const done = must(
        await supabase.rpc("cancel_line", {
          p_id: crypto.randomUUID(),
          p_line: d.id,
          p_reason: d.reason,
        }),
      );
      return done === "done"
        ? "Taken back. Both lines stay on the bill."
        : "The office was asked. It comes off the bill when they say yes.";
    },
  );
}

export async function askRefund(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: DESK,
      schema: z.object({
        bill: z.uuid(),
        amount,
        method: z.enum(keyOf(METHODS)),
        currency: z.enum(keyOf(CURRENCY_NAMES)),
        reason: why,
      }),
      revalidate: ALL_PAGES,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("ask_refund", {
          p_id: crypto.randomUUID(),
          p_bill: d.bill,
          p_amount: d.amount,
          p_method: d.method,
          p_currency: d.currency,
          p_reason: d.reason,
        }),
      );
      return "Asked. Somebody else approves it, then the money can go back.";
    },
  );
}

export async function decideRequest(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OFFICE,
      schema: z.object({ id: z.uuid(), approve: checkbox, reason: optionalText }),
      revalidate: ALL_PAGES,
    },
    async (d, { supabase }) => {
      const receipt = must(
        await supabase.rpc("decide_request", {
          p_id: d.id,
          p_approve: d.approve,
          p_note: orNull(d.reason),
        }),
      ) as string | null;
      if (!d.approve) return "Refused.";
      return receipt ? `Approved. The refund has receipt ${receipt}.` : "Approved.";
    },
  );
}

const roomSchema = z.object({ id: z.uuid() });

export async function chargeLate(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: DESK, schema: roomSchema, revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      must(await supabase.rpc("charge_late", { p_id: d.id }));
      return "It is on the bill.";
    },
  );
}

export async function allowLate(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: DESK, schema: roomSchema, revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      must(await supabase.rpc("allow_late", { p_id: d.id }));
      return "The late check-out is on the bill.";
    },
  );
}

const outSchema = z.object({
  id: z.uuid(),
  booking: z.uuid(),
  late_free: optionalText,
  open_reason: optionalText,
  pay_by: z
    .union([z.literal(""), z.iso.date("Enter the day")])
    .optional()
    .transform((v) => v || null),
});

export async function checkOut(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: DESK, schema: outSchema, revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("check_out", {
          p_id: d.id,
          p_late_reason: orNull(d.late_free),
          p_open_reason: orNull(d.open_reason),
          p_pay_by: orNull(d.pay_by),
        }),
      );
      redirect(`/bookings/${d.booking}?new=out`);
    },
  );
}
