"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { must, optionalText, orNull, requiredText, runAction, uuid } from "@/lib/action";
import { amountField, isoDate } from "@corex/product/fields";
import { OWNER } from "@/lib/roles";
import { roomNumbersField } from "@/lib/rooms";
import { whole } from "@/lib/schemas";

const price = amountField("Enter a price, for example 45");
const optionalPrice = z
  .string()
  .optional()
  .transform((v) => v?.trim() || null)
  .pipe(z.union([z.null(), amountField("Enter a price, or leave it empty")]));

const typeSchema = z.object({
  id: z.uuid().optional(),
  name: requiredText("the name", 40),
  detail: optionalText,
  sleeps: whole("how many people", 1, 20),
  price,
  weekend: optionalPrice,
  day_use: optionalPrice,
});

export async function saveRoomType(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: typeSchema, revalidate: ["/"], demoBlocked: true },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("save_room_type", {
          p_id: orNull(d.id),
          p_name: d.name,
          p_detail: orNull(d.detail),
          p_sleeps: d.sleeps,
          p_price: d.price,
          p_weekend: d.weekend ?? d.price,
          p_day_use: orNull(d.day_use),
        }),
      );
      return d.id ? "Saved. New prices count for new bookings only." : `${d.name} is ready.`;
    },
  );
}

const hallSchema = z
  .object({
    id: z.uuid().optional(),
    name: requiredText("the name", 60),
    people: whole("how many people", 1, 5000),
    day: optionalPrice,
    hour: optionalPrice,
    setup: optionalPrice,
  })
  .refine((d) => d.day !== null || d.hour !== null, {
    path: ["day"],
    message: "Enter a price for a day or for an hour",
  });

export async function saveHall(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: hallSchema, revalidate: ["/"], demoBlocked: true },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("save_hall", {
          p_id: orNull(d.id),
          p_name: d.name,
          p_people: d.people,
          p_hour: orNull(d.hour),
          p_day: orNull(d.day),
          p_setup: d.setup ?? 0,
        }),
      );
      return d.id ? "Saved. New prices count for new events only." : `${d.name} is ready.`;
    },
  );
}

export async function removeHall(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OWNER,
      schema: z.object({ id: z.uuid() }),
      revalidate: ["/"],
      demoBlocked: true,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("remove_hall", { p_id: d.id }));
      return "Removed. Its old events stay.";
    },
  );
}

export async function savePackage(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OWNER,
      schema: z.object({
        id: z.uuid().optional(),
        name: requiredText("the name", 80),
        per: z.enum(["guest", "event"]),
        price,
      }),
      revalidate: ["/"],
      demoBlocked: true,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("save_event_package", {
          p_id: orNull(d.id),
          p_name: d.name,
          p_per_guest: d.per === "guest",
          p_price: d.price,
        }),
      );
      return "Saved.";
    },
  );
}

export async function removePackage(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OWNER,
      schema: z.object({ id: z.uuid() }),
      revalidate: ["/"],
      demoBlocked: true,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("remove_event_package", { p_id: d.id }));
      return "Removed. Events that already have it keep it.";
    },
  );
}

const floor = whole("the floor", 0, 60);

export async function addRooms(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OWNER,
      schema: z.object({ type: uuid("a room type"), floor, numbers: roomNumbersField }),
      revalidate: ["/"],
      demoBlocked: true,
    },
    async (d, { supabase }) => {
      const count = must(
        await supabase.rpc("add_rooms", {
          p_type: d.type,
          p_floor: d.floor,
          p_numbers: d.numbers,
        }),
      );
      return count === 1 ? "1 room added." : `${count} rooms added.`;
    },
  );
}

const roomSchema = z.object({
  id: z.uuid(),
  number: requiredText("the room number", 10),
  type: uuid("a room type"),
  floor,
});

export async function saveRoom(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: roomSchema, revalidate: ["/"], demoBlocked: true },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("save_room", {
          p_id: d.id,
          p_number: d.number,
          p_type: d.type,
          p_floor: d.floor,
        }),
      );
    },
  );
}

const remove = (
  formData: FormData,
  name: "remove_room" | "remove_room_type" | "remove_season",
): Promise<FormState> =>
  runAction(
    formData,
    {
      roles: OWNER,
      schema: z.object({ id: z.uuid() }),
      revalidate: ["/"],
      demoBlocked: true,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc(name, { p_id: d.id }));
      return "Removed.";
    },
  );

export async function removeRoom(_previous: FormState, formData: FormData): Promise<FormState> {
  return remove(formData, "remove_room");
}
export async function removeExtra(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: z.object({ id: z.uuid() }), revalidate: ["/"], demoBlocked: true },
    async (d, { supabase }) => {
      must(await supabase.rpc("remove_extra", { p_id: d.id }));
      return "Removed.";
    },
  );
}

export async function saveExtra(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OWNER,
      schema: z.object({ id: z.uuid().optional(), name: requiredText("the name", 60), price }),
      revalidate: ["/"],
      demoBlocked: true,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("save_extra", { p_id: orNull(d.id), p_name: d.name, p_price: d.price }),
      );
      return "Saved.";
    },
  );
}

export async function removeRoomType(_previous: FormState, formData: FormData): Promise<FormState> {
  return remove(formData, "remove_room_type");
}
export async function removeSeason(_previous: FormState, formData: FormData): Promise<FormState> {
  return remove(formData, "remove_season");
}

const seasonSchema = z.object({
  id: z.uuid().optional(),
  name: requiredText("the name", 60),
  from: isoDate("the first night"),
  until: isoDate("the last night"),
  direction: z.enum(["more", "less"]),
  percent: whole("a percentage", 1, 300),
});

export async function saveSeason(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: seasonSchema, revalidate: ["/"], demoBlocked: true },
    async (d, { supabase }) => {
      if (d.direction === "less" && d.percent > 90)
        return { status: "error", message: "A season can take off 90% at most." };
      must(
        await supabase.rpc("save_season", {
          p_id: orNull(d.id),
          p_name: d.name,
          p_from: d.from,
          p_until: d.until,
          p_percent: d.direction === "less" ? -d.percent : d.percent,
        }),
      );
      return "Saved. It counts for new bookings only.";
    },
  );
}
