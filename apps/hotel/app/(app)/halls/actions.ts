"use server";

import { amountField, isoDate } from "@corex/product/fields";
import type { FormState } from "@corex/product/form-state";
import { rows } from "@corex/product/queries";
import { redirect } from "next/navigation";
import { z } from "zod";
import { must, optionalText, orNull, requiredText, runAction, uuid } from "@/lib/action";
import { isDay } from "@/lib/days";
import { guestFields, guestOf, NAME_NEEDED, needsName } from "@/lib/guest-form";
import { DESK } from "@/lib/roles";
import { checkbox, optionalTime, whole } from "@/lib/schemas";
import { requireRoles } from "@/lib/session";

const ALL_PAGES = ["/"];
const id = z.uuid();

export type Busy = {
  id: string;
  name: string;
  setup_from: string;
  clear_until: string;
};

/** What is in a hall around these days, for the form. */
export async function hallBusy(hall: string, from: string, until: string): Promise<Busy[]> {
  const { supabase } = await requireRoles(DESK);
  if (!z.uuid().safeParse(hall).success || !isDay(from) || !isDay(until)) return [];
  const day = 86_400_000;
  return rows(
    await supabase
      .from("events")
      .select("id, name, setup_from, clear_until")
      .eq("hall_id", hall)
      .eq("status", "booked")
      // One day more on both sides, wherever the hotel is.
      .lt("setup_from", new Date(Date.parse(until) + 2 * day).toISOString())
      .gt("clear_until", new Date(Date.parse(from) - day).toISOString())
      .order("setup_from")
      .limit(200),
  );
}

const time = (label: string) =>
  z.string().regex(/^(([01]\d|2[0-3]):[03]0|24:00)$/, `Choose ${label}`);

const packagesField = z.string().transform((v, ctx) => {
  const parsed = z
    .array(z.object({ id: z.uuid(), count: z.number().int().min(1).max(999) }))
    .max(60)
    .safeParse(JSON.parse(v || "[]"));
  if (parsed.success) return parsed.data;
  ctx.addIssue({ code: "custom", message: "Choose the packages again" });
  return z.NEVER;
});

const eventSchema = z
  .object({
    id,
    ...guestFields,
    event_name: requiredText("a name for the event", 120),
    hall: uuid("a hall"),
    by: z.enum(["hour", "day"]),
    from_day: isoDate("the day"),
    from_time: time("when it starts"),
    until_day: isoDate("the day it ends"),
    until_time: time("when it ends"),
    around: checkbox,
    setup_day: isoDate("the day of setting up").or(z.literal("")).optional(),
    setup_time: time("when setting up starts").optional(),
    clear_day: isoDate("the day it is clear again").or(z.literal("")).optional(),
    clear_time: time("when it is clear again").optional(),
    people: whole("how many people come", 1, 5000),
    packages: packagesField,
    tables: optionalText,
    food_at: optionalTime,
    pay_by: isoDate("a day").or(z.literal("")).optional(),
    note: optionalText,
    hold: checkbox,
  })
  .refine(needsName, NAME_NEEDED);

export async function saveEvent(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: DESK, schema: eventSchema, revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      const guest = await guestOf(supabase, d);
      const starts = `${d.from_day} ${d.from_time}`;
      const ends = `${d.until_day} ${d.until_time}`;
      must(
        await supabase.rpc("save_event", {
          p_id: d.id,
          p_name: d.event_name,
          p_guest: guest,
          p_company: orNull(d.company),
          p_hall: d.hall,
          p_setup: d.around && d.setup_day ? `${d.setup_day} ${d.setup_time}` : starts,
          p_starts: starts,
          p_ends: ends,
          p_clear: d.around && d.clear_day ? `${d.clear_day} ${d.clear_time}` : ends,
          p_by: d.by,
          p_people: d.people,
          p_packages: d.packages,
          p_tables: orNull(d.tables),
          p_food_at: orNull(d.food_at),
          p_pay_by: orNull(d.pay_by || null),
          p_note: orNull(d.note),
          p_hold_hours: d.hold ? 48 : 0,
        }),
      );
      redirect(`/halls/${d.id}?saved=1`);
    },
  );
}

const addSchema = z.object({
  id,
  what: requiredText("what it is", 100),
  amount: amountField("Enter an amount, for example 25"),
});

export async function addToEvent(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: DESK, schema: addSchema, revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("add_to_event", {
          p_id: crypto.randomUUID(),
          p_event: d.id,
          p_what: d.what,
          p_amount: d.amount,
        }),
      );
      return "Added.";
    },
  );
}

const cancelSchema = z.object({
  id,
  reason: requiredText("why", 300),
  keep: z
    .string()
    .optional()
    .transform((v) => v?.trim() || "0")
    .pipe(amountField("Enter an amount, or 0", { zero: true })),
});

export async function cancelEvent(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: DESK, schema: cancelSchema, revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      must(await supabase.rpc("cancel_event", { p_id: d.id, p_reason: d.reason, p_keep: d.keep }));
      return "Cancelled. The hall is free again.";
    },
  );
}

/** A booking that has nothing to do with the event after all. */
export async function unlinkBooking(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: DESK, schema: z.object({ id }), revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("set_booking_event", {
          p_booking: d.id,
          p_event: orNull<string>(null),
        }),
      );
      return "The booking stays, without the event.";
    },
  );
}
