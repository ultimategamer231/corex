"use server";

import type { FormState } from "@corex/product/form-state";
import { longDay } from "@corex/product/format";
import { z } from "zod";
import { must, optionalText, requiredText, runAction, uuid } from "@/lib/action";
import { WEEKDAYS } from "@/lib/booking";
import { amountText, toMinor } from "@/lib/clinic";
import { ADMIN } from "@/lib/roles";
import { isoDate } from "@corex/product/fields";

const PAGES = ["/settings", "/book", "/appointments"];
const time = z.union([z.literal(""), z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, "Enter a time")]);
const whole = (min: number, max: number, message: string) =>
  z.coerce.number({ error: message }).int(message).min(min, message).max(max, message);

const timesSchema = z
  .object({
    slot_minutes: whole(10, 60, "Choose the length of a visit"),
    booking_days: whole(1, 60, "Enter 1 to 60 days"),
    notice_hours: whole(0, 72, "Enter 0 to 72 hours"),
    bring_note: z
      .string()
      .trim()
      .max(500, "Use at most 500 characters")
      .optional()
      .transform((v) => v ?? ""),
    ...Object.fromEntries(
      WEEKDAYS.flatMap((_, i) => [
        [`opens_${i + 1}`, time.optional()],
        [`closes_${i + 1}`, time.optional()],
      ]),
    ),
  })
  .loose()
  .transform((d, ctx) => {
    const hours: { day: number; opens: string; closes: string }[] = [];
    WEEKDAYS.forEach((name, i) => {
      const opens = String(d[`opens_${i + 1}`] ?? "");
      const closes = String(d[`closes_${i + 1}`] ?? "");
      if (!opens && !closes) return;
      if (!opens || !closes || opens >= closes)
        ctx.addIssue({
          code: "custom",
          path: [`closes_${i + 1}`],
          message: `${name}: closing comes after opening. Empty both when the center is closed.`,
        });
      else hours.push({ day: i + 1, opens, closes });
    });
    return { ...d, hours };
  });

/** Opening hours and how far ahead patients can book. */
export async function saveBookingTimes(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: ADMIN, schema: timesSchema, revalidate: PAGES, demoBlocked: true },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("set_booking_times", {
          p_hours: d.hours,
          p_slot_minutes: d.slot_minutes,
          p_days: d.booking_days,
          p_notice_hours: d.notice_hours,
          p_bring_note: d.bring_note,
        }),
      );
      return "Saved. Bookings already made keep their time.";
    },
  );
}

const weekdays = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((v) => [v ?? []].flat().map(Number))
  .pipe(z.array(z.number().int().min(1).max(7)));

export async function saveBookingDoctor(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: ADMIN,
      schema: z.object({ doctor: uuid("a doctor"), weekday: weekdays }),
      revalidate: PAGES,
      demoBlocked: true,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("set_booking_doctor", {
          p_doctor_id: d.doctor,
          p_weekdays: d.weekday,
        }),
      );
      return d.weekday.length ? "Saved." : "This doctor cannot be booked online now.";
    },
  );
}

/** Puts a service on the booking page, under words patients understand. */
export async function saveOnlineService(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: ADMIN,
      schema: z.object({
        id: uuid("a service"),
        online_name: requiredText("the name patients see", 60),
        online_hint: z.string().trim().max(80, "Use at most 80 characters").optional(),
      }),
      revalidate: PAGES,
      demoBlocked: true,
    },
    async (d, { supabase }) => {
      must(
        await supabase
          .from("services")
          .update({
            online: true,
            online_name: d.online_name,
            online_hint: d.online_hint || null,
          })
          .eq("id", d.id)
          .eq("active", true)
          .eq("kind", "service"),
      );
      return `${d.online_name} is on the booking page.`;
    },
  );
}

export async function removeOnlineService(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: ADMIN, schema: z.object({ id: uuid() }), revalidate: PAGES, demoBlocked: true },
    async (d, { supabase }) => {
      must(await supabase.from("services").update({ online: false }).eq("id", d.id));
      return "Taken off the booking page. It stays on the price list.";
    },
  );
}

export async function saveBookingDeposit(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: ADMIN,
      schema: z.object({
        amount: amountText,
        currency: z.enum(["USD", "LRD"], { error: "Choose the currency" }),
        number: requiredText("the mobile money number", 60).refine(
          (v) => v.length >= 3,
          "Enter the mobile money number",
        ),
      }),
      revalidate: PAGES,
      demoBlocked: true,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("set_booking_deposit", {
          p_amount_minor: toMinor(d.amount, d.currency),
          p_currency: d.currency,
          p_number: d.number,
        }),
      );
      return "Saved. New bookings ask for this deposit.";
    },
  );
}

export async function addDayOff(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: ADMIN,
      schema: z.object({
        day: isoDate("the day"),
        doctor: z.union([z.literal(""), z.uuid()]).optional(),
        reason: optionalText.pipe(z.string().max(120, "Use at most 120 characters").nullable()),
      }),
      revalidate: PAGES,
      demoBlocked: true,
    },
    async (d, { supabase }) => {
      const booked = must(
        await supabase.rpc("add_day_off", {
          p_day: d.day,
          // The database takes null for "the whole center" and for no reason.
          p_doctor_id: (d.doctor || null) as string,
          p_reason: d.reason as string,
        }),
      );
      return booked
        ? `Nobody can book ${longDay(d.day)} any more. ${booked} ${booked === 1 ? "person is" : "people are"} already booked: call them from Appointments.`
        : `Nobody can book ${longDay(d.day)} any more.`;
    },
  );
}

export async function removeDayOff(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: ADMIN, schema: z.object({ id: uuid() }), revalidate: PAGES, demoBlocked: true },
    async (d, { supabase }) => {
      must(await supabase.rpc("remove_day_off", { p_id: d.id }));
      return "This day can be booked again.";
    },
  );
}
