"use server";

import { amountField, isoDate } from "@corex/product/fields";
import type { FormState } from "@corex/product/form-state";
import { redirect } from "next/navigation";
import { z } from "zod";
import { must, optionalText, orNull, requiredText, runAction, uuid } from "@/lib/action";
import { CURRENCY_NAMES, METHODS, typedMinor } from "@/lib/money";
import { tidyName } from "@/lib/names";
import { DESK, OFFICE, OWNER } from "@/lib/roles";
import { checkbox, keyOf, optionalPhone, uuidList, whole } from "@/lib/schemas";

const ALL_PAGES = ["/"];
const id = z.uuid();

const companySchema = z.object({
  id: id.optional(),
  name: requiredText("the name of the company", 120),
  contact: optionalText,
  phone: optionalPhone,
  email: z.union([z.literal(""), z.email("Enter an email address, or leave it empty")]).optional(),
  address: optionalText,
  note: optionalText,
  pay_days: whole("how many days", 0, 180),
});

export async function saveCompany(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OFFICE, schema: companySchema, revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      const saved = must(
        await supabase.rpc("save_company", {
          p_id: orNull(d.id),
          p_name: d.name,
          p_contact: orNull(d.contact),
          p_phone: orNull(d.phone),
          p_email: orNull(d.email),
          p_address: orNull(d.address),
          p_note: orNull(d.note),
          p_pay_days: d.pay_days,
        }),
      );
      if (!d.id) redirect(`/companies/${saved}`);
      return "Saved.";
    },
  );
}

const words = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]))
  .pipe(z.array(z.string().max(40)).max(50));

const paysSchema = z
  .object({
    id,
    room: checkbox,
    food: checkbox,
    /** Empty: whatever they eat. */
    food_a_day: z.string().optional(),
    guest_parts: words,
    extras: uuidList,
  })
  .refine((d) => !d.food_a_day?.trim() || typedMinor(d.food_a_day), {
    path: ["food_a_day"],
    message: "Enter an amount, for example 20, or leave it empty",
  });

export async function saveCompanyPays(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    formData,
    { roles: OFFICE, schema: paysSchema, revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("save_company_pays", {
          p_id: d.id,
          p_room: d.room,
          p_food: d.food,
          p_food_a_day: orNull(d.food_a_day?.trim() ? typedMinor(d.food_a_day) : null),
          p_guest_parts: d.guest_parts,
          p_extras: d.extras,
        }),
      );
      return "Saved. It counts from now on.";
    },
  );
}

const priceSchema = z.object({
  id,
  type: uuid("a room type"),
  price: amountField("Enter a price, for example 60"),
  until: isoDate("the last day").or(z.literal("")).optional(),
});

export async function savePrice(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: priceSchema, revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("save_company_price", {
          p_company: d.id,
          p_type: d.type,
          p_price: d.price,
          p_until: orNull(d.until || null),
        }),
      );
      return "Saved. New bookings get this price.";
    },
  );
}

export async function removePrice(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: z.object({ id, type: z.uuid() }), revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("save_company_price", {
          p_company: d.id,
          p_type: d.type,
          p_price: orNull<number>(null),
          p_until: orNull<string>(null),
        }),
      );
      return "Removed. New bookings get the price of the list.";
    },
  );
}

const guestSchema = z
  .object({
    id,
    guest_id: id.optional().or(z.literal("").transform(() => undefined)),
    new_guest_id: id,
    name: z.string().trim().max(120, "Use at most 120 characters").transform(tidyName),
    phone: optionalPhone,
    messages_ok: checkbox,
  })
  .refine((d) => d.guest_id ?? d.name, { path: ["name"], message: "Enter the name" });

export async function addPerson(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OFFICE, schema: guestSchema, revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      const guest =
        d.guest_id ??
        must(
          await supabase.rpc("save_guest", {
            p_id: d.new_guest_id,
            p_name: d.name,
            p_phone: orNull(d.phone),
            p_email: "",
            p_note: "",
            p_messages: d.messages_ok,
          }),
        );
      must(
        await supabase.rpc("set_company_guest", { p_company: d.id, p_guest: guest, p_may: true }),
      );
      return `${d.name} may stay now.`;
    },
  );
}

export async function removePerson(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OFFICE, schema: z.object({ id, guest: id }), revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("set_company_guest", {
          p_company: d.id,
          p_guest: d.guest,
          p_may: false,
        }),
      );
      return "Taken off the list.";
    },
  );
}

export async function closeCompany(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OFFICE, schema: z.object({ id }), revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      must(await supabase.rpc("close_company", { p_id: d.id }));
      redirect("/companies");
    },
  );
}

export async function sendInvoice(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OFFICE, schema: z.object({ id }), revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      must(await supabase.rpc("send_invoice", { p_bill: d.id }));
      return "Written down as sent.";
    },
  );
}

/** `bill` is the company here: the form is the same as for a guest. */
const paySchema = z.object({
  id,
  bill: id,
  method: z.enum(keyOf(METHODS)),
  currency: z.enum(keyOf(CURRENCY_NAMES)),
  amount: amountField("Enter an amount, for example 450", { max: 10_000_000_000n }),
  reference: optionalText,
  seen: checkbox,
});

export async function payCompany(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: DESK, schema: paySchema, revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("pay_company", {
          p_id: d.id,
          p_company: d.bill,
          p_method: d.method,
          p_currency: d.currency,
          p_amount: d.amount,
          p_reference: orNull(d.reference),
          p_seen: d.seen,
        }),
      );
      redirect(`/companies/${d.bill}?paid=${d.id}`);
    },
  );
}

/** Who pays for a booking that is there already. */
export async function setPayer(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: DESK,
      schema: z.object({ booking: id, company: z.union([z.literal(""), z.uuid()]) }),
      revalidate: ALL_PAGES,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("set_booking_company", {
          p_booking: d.booking,
          p_company: orNull(d.company || null),
        }),
      );
      return "Saved. It counts from now on.";
    },
  );
}
