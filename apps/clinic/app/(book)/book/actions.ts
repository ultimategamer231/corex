"use server";

import { fieldErrorsOf } from "@corex/product/errors";
import { formObject } from "@corex/product/fields";
import type { FormState } from "@corex/product/form-state";
import { closedForGuests } from "@corex/product/subscription";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { bookingSchema, moveSchema, referenceSchema } from "@/lib/booking";
import { forgetDevice, getWelcome, knownDevice, mayBook, ownDevice, send } from "@/lib/online";

const error = (message: string, fieldErrors?: Record<string, string>): FormState => ({
  status: "error",
  message,
  fieldErrors,
});
const TOO_MANY = "Too many bookings from this network. Please call the center.";
const NOT_HERE = "This booking is not on this phone.";

function check<S extends z.ZodType>(schema: S, formData: FormData): z.infer<S> | FormState {
  const parsed = schema.safeParse(formObject(formData));
  if (parsed.success) return parsed.data;
  const fields = fieldErrorsOf(parsed.error.issues);
  return error(fields.at ?? "Please check the highlighted fields.", fields);
}
const failed = (v: unknown): v is FormState =>
  typeof v === "object" && v !== null && "status" in v && v.status === "error";

/** A new booking. It waits apart from the patient records until reception has checked it. */
export async function book(_previous: FormState, formData: FormData): Promise<FormState> {
  const stop = await closedForGuests();
  if (stop) return stop;
  const { deposit } = await getWelcome();
  const d = check(deposit ? bookingSchema.extend(referenceSchema.shape) : bookingSchema, formData);
  if (failed(d)) return d;
  if (!(await mayBook())) return error(TOO_MANY);
  const device = await ownDevice();
  const result = await send((db) =>
    db.rpc("online_book", {
      p_device: device,
      p_service: d.service,
      // The database takes null for these three; the generated types do not know that.
      p_doctor: d.doctor as string,
      p_starts_at: d.at,
      p_name: d.full_name,
      p_phone: d.phone,
      p_birth: d.date_of_birth as string,
      p_reference: ("reference" in d ? d.reference : null) as string,
    }),
  );
  if ("message" in result) return error(result.message);
  redirect(`/book/mine?new=${Number(result.value)}`);
}

export async function moveBooking(_previous: FormState, formData: FormData): Promise<FormState> {
  const stop = await closedForGuests();
  if (stop) return stop;
  const d = check(moveSchema, formData);
  if (failed(d)) return d;
  const device = await knownDevice();
  if (!device) return error(NOT_HERE);
  if (!(await mayBook())) return error(TOO_MANY);
  const result = await send((db) =>
    db.rpc("online_move", {
      p_device: device,
      p_booking: d.booking,
      p_doctor: d.doctor as string,
      p_starts_at: d.at,
    }),
  );
  if ("message" in result) return error(result.message);
  redirect("/book/mine?moved=1");
}

const one = z.object({ booking: z.uuid() });

/** Always possible: a patient who cannot come must be able to say so. */
export async function cancelBooking(_previous: FormState, formData: FormData): Promise<FormState> {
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

/** Another reference, after the cashier did not find the first one. */
export async function sendReference(_previous: FormState, formData: FormData): Promise<FormState> {
  const stop = await closedForGuests();
  if (stop) return stop;
  const d = check(one.extend(referenceSchema.shape), formData);
  if (failed(d)) return d;
  const device = await knownDevice();
  if (!device) return error(NOT_HERE);
  if (!(await mayBook())) return error(TOO_MANY);
  const result = await send((db) =>
    db.rpc("online_reference", {
      p_device: device,
      p_booking: d.booking,
      p_reference: d.reference,
    }),
  );
  if ("message" in result) return error(result.message);
  revalidatePath("/book", "layout");
  return { status: "success", message: "Thank you. We check it again." };
}

/** For a borrowed phone: the bookings stay, this phone no longer shows them. */
export async function forgetPhone(): Promise<FormState> {
  await forgetDevice();
  redirect("/book");
}
