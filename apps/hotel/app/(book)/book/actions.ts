"use server";

import { phoneE164 } from "@corex/core/phone";
import { fieldErrorsOf } from "@corex/product/errors";
import { formObject, isoDate, optionalText, requiredText, uuid } from "@corex/product/fields";
import type { FormState } from "@corex/product/form-state";
import { closedForGuests } from "@corex/product/subscription";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { orNull } from "@/lib/action";
import {
  forgetDevice,
  getWelcome,
  knownDevice,
  linkHash,
  mayBook,
  ownDevice,
  send,
} from "@/lib/online";
import { checkbox } from "@/lib/schemas";

const error = (message: string, fieldErrors?: Record<string, string>): FormState => ({
  status: "error",
  message,
  fieldErrors,
});
const TOO_MANY = "Too many tries from this network. Please call us.";
const NOT_HERE = "This booking is not on this phone.";

function check<S extends z.ZodType>(schema: S, formData: FormData): z.infer<S> | FormState {
  const parsed = schema.safeParse(formObject(formData));
  if (parsed.success) return parsed.data;
  return error("Please check the highlighted fields.", fieldErrorsOf(parsed.error.issues));
}
const failed = (v: unknown): v is FormState =>
  typeof v === "object" && v !== null && "status" in v && v.status === "error";

const people = z.coerce.number().int().min(0).max(20);
const currency = z.enum(["USD", "LRD"]).optional();
const bookingSchema = z.object({
  id: uuid("a booking"),
  type: uuid("a room"),
  from: isoDate("the day you arrive"),
  until: isoDate("the day you leave"),
  adults: people,
  children: people,
  name: requiredText("your name", 120).refine((v) => v.length >= 2, "Enter your name"),
  phone: z.string({ error: "Enter your phone number" }).transform((v, ctx) => {
    const number = phoneE164(v);
    if (number) return number;
    ctx.addIssue({ code: "custom", message: "Enter a phone number like 0770 001 234" });
    return z.NEVER;
  }),
  messages: checkbox,
  note: optionalText,
  reference: optionalText,
  currency,
});

/** The guest books. Rooms, prices and limits are checked by the database. */
export async function book(_previous: FormState, formData: FormData): Promise<FormState> {
  const stop = await closedForGuests();
  if (stop) return stop;
  const d = check(bookingSchema, formData);
  if (failed(d)) return d;
  if (!(await mayBook())) return error(TOO_MANY);
  const { currency: usual } = await getWelcome();
  const device = await ownDevice();
  const result = await send((db) =>
    db.rpc("online_book", {
      p_id: d.id,
      p_device: device,
      p_type: d.type,
      p_from: d.from,
      p_until: d.until,
      p_adults: d.adults,
      p_children: d.children,
      p_name: d.name,
      p_phone: d.phone,
      p_messages: d.messages,
      p_note: orNull(d.note),
      p_reference: orNull(d.reference),
      p_currency: d.currency ?? usual,
    }),
  );
  if ("message" in result) return error(result.message);
  redirect(`/book/mine?new=${d.id}`);
}

const one = z.object({ booking: uuid("a booking") });

/** The guest sent the deposit, or types the number again after it was not found. */
export async function sendDeposit(_previous: FormState, formData: FormData): Promise<FormState> {
  const stop = await closedForGuests();
  if (stop) return stop;
  const d = check(
    one.extend({ reference: requiredText("the number in the money message", 60), currency }),
    formData,
  );
  if (failed(d)) return d;
  const device = await knownDevice();
  if (!device) return error(NOT_HERE);
  if (!(await mayBook())) return error(TOO_MANY);
  const { currency: usual } = await getWelcome();
  const result = await send((db) =>
    db.rpc("online_pay", {
      p_device: device,
      p_booking: d.booking,
      p_reference: d.reference,
      p_currency: d.currency ?? usual,
    }),
  );
  if ("message" in result) return error(result.message);
  revalidatePath("/book", "layout");
  return { status: "success", message: "Thank you. We look for it now." };
}

/** Always possible: a guest who cannot come must be able to say so. */
export async function cancelMine(_previous: FormState, formData: FormData): Promise<FormState> {
  const d = check(one, formData);
  if (failed(d)) return d;
  const device = await knownDevice();
  if (!device) return error(NOT_HERE);
  const result = await send((db) =>
    db.rpc("online_cancel", { p_device: device, p_booking: d.booking }),
  );
  if ("message" in result) return error(result.message);
  revalidatePath("/book", "layout");
  return { status: "success", message: "Your booking is cancelled." };
}

/** The guest opened the link from the hotel and pressed the button: it is used up now. */
export async function openLink(_previous: FormState, formData: FormData): Promise<FormState> {
  const stop = await closedForGuests();
  if (stop) return stop;
  const d = check(z.object({ code: z.string().min(20).max(100) }), formData);
  if (failed(d)) return error("This link is not complete. Ask us for a new one.");
  if (!(await mayBook())) return error(TOO_MANY);
  const device = await ownDevice();
  const result = await send((db) =>
    db.rpc("online_open", { p_link: linkHash(d.code), p_device: device }),
  );
  if ("message" in result) return error(result.message);
  redirect("/book/mine");
}

/** For a borrowed phone: the bookings stay, this phone no longer shows them. */
export async function forgetPhone(): Promise<FormState> {
  await forgetDevice();
  redirect("/book");
}
