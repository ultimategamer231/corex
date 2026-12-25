"use server";

import type { FormState } from "@corex/product/form-state";
import { isoDate } from "@corex/product/fields";
import { rows } from "@corex/product/queries";
import { cleanSearch, phonePart } from "@corex/product/search";
import { redirect } from "next/navigation";
import { z } from "zod";
import { must, optionalText, orNull, requiredText, runAction, uuid } from "@/lib/action";
import { DESK_SOURCES, ID_KINDS } from "@/lib/bookings";
import { tidyName } from "@/lib/names";
import { DESK } from "@/lib/roles";
import { checkbox, idNumber, keyOf, optionalPhone, optionalTime, whole } from "@/lib/schemas";
import { requireRoles } from "@/lib/session";
import type { HotelDb } from "@/lib/supabase";

export type KnownGuest = {
  id: string;
  name: string;
  phone: string | null;
  note: string | null;
  stays: number;
  last: string | null;
};

/** Guests by name or phone, for "stayed here before". */
export async function findGuests(text: string): Promise<KnownGuest[]> {
  const { supabase } = await requireRoles(DESK);
  const term = cleanSearch(text);
  if (term.length < 3) return [];
  const phone = phonePart(term);
  const query = supabase.from("guests").select("id, name, phone, note");
  const guests = rows(
    await (phone ? query.ilike("phone", `%${phone}%`) : query.ilike("name", `%${term}%`))
      .order("name")
      .order("id")
      .limit(4),
  );
  if (guests.length === 0) return [];
  const stays = rows(
    await supabase
      .from("booking_list")
      .select("guest_id, from_date")
      .in(
        "guest_id",
        guests.map((g) => g.id),
      )
      .in("status", ["in", "out"])
      .order("from_date", { ascending: false })
      .limit(1000),
  );
  return guests.map((g) => {
    const mine = stays.filter((s) => s.guest_id === g.id);
    return { ...g, stays: mine.length, last: mine[0]?.from_date ?? null };
  });
}

const roomsField = z.string().transform((v, ctx) => {
  const parsed = z
    .array(z.object({ type: z.uuid(), room: z.uuid().nullable() }))
    .min(1, "Choose at least one room.")
    .max(60)
    .safeParse(JSON.parse(v || "[]"));
  if (parsed.success) return parsed.data;
  ctx.addIssue({ code: "custom", message: "Choose at least one room" });
  return z.NEVER;
});

const guestFields = {
  guest_id: z
    .uuid()
    .optional()
    .or(z.literal("").transform(() => undefined)),
  new_guest_id: z.uuid(),
  company: z
    .uuid()
    .optional()
    .or(z.literal("").transform(() => undefined)),
  name: z
    .string()
    .trim()
    .max(120, "Use at most 120 characters")
    .transform((v) => (v ? tidyName(v) : v)),
  phone: optionalPhone,
  messages_ok: checkbox,
};
type GuestFields = {
  guest_id?: string;
  new_guest_id: string;
  name: string;
  phone: string | null;
  messages_ok: boolean;
};

const needsName = (d: { guest_id?: string; name: string }) => Boolean(d.guest_id ?? d.name);
const NAME_NEEDED = { path: ["name"], message: "Enter the name of the guest" };
/** A company named its people, so nobody is written down here for it. */
const knownForCompany = (d: { guest_id?: string; company?: string }) =>
  !d.company || Boolean(d.guest_id);
const WHO_NEEDED = { path: ["guest_id"], message: "Choose who comes" };

/** The guest somebody chose, or a new one with the id the form made. */
async function guestOf(supabase: HotelDb, d: GuestFields): Promise<string> {
  if (d.guest_id) return d.guest_id;
  return must(
    await supabase.rpc("save_guest", {
      p_id: d.new_guest_id,
      p_name: d.name,
      p_phone: orNull(d.phone),
      p_email: "",
      p_note: "",
      p_messages: d.messages_ok,
    }),
  );
}

const bookingSchema = z
  .object({
    id: z.uuid(),
    ...guestFields,
    from: isoDate("the day of arrival"),
    until: isoDate("the day of leaving"),
    day_use: checkbox,
    rooms: roomsField,
    adults: whole("how many adults", 1, 200),
    children: whole("how many children", 0, 200),
    source: z.enum(DESK_SOURCES),
    arrives_at: optionalTime,
    note: optionalText,
    hold: checkbox,
  })
  .refine(knownForCompany, WHO_NEEDED)
  .refine(needsName, NAME_NEEDED);

export async function saveBooking(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, { roles: DESK, schema: bookingSchema }, async (d, { supabase }) => {
    const guest = await guestOf(supabase, d);
    must(
      await supabase.rpc("add_booking", {
        p_id: d.id,
        p_guest: guest,
        p_from: d.from,
        p_until: d.day_use ? d.from : d.until,
        p_day_use: d.day_use,
        p_rooms: d.rooms,
        p_adults: d.adults,
        p_children: d.children,
        p_source: d.source,
        p_arrives: orNull(d.arrives_at),
        p_note: orNull(d.note),
        p_hold_hours: d.hold ? 48 : 0,
        p_company: orNull(d.company),
      }),
    );
    redirect(`/bookings/${d.id}?new=1`);
  });
}

const walkInSchema = z
  .object({
    id: z.uuid(),
    ...guestFields,
    until: isoDate("the day of leaving"),
    day_use: checkbox,
    rooms: roomsField,
    adults: whole("how many adults", 1, 200),
    children: whole("how many children", 0, 200),
    note: optionalText,
    id_kind: z.enum(keyOf(ID_KINDS)).optional(),
    id_number: idNumber,
  })
  .refine(knownForCompany, WHO_NEEDED)
  .refine(needsName, NAME_NEEDED);

/** Books and checks in at once, or saves nothing. */
export async function walkIn(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: DESK, schema: walkInSchema, revalidate: ["/"] },
    async (d, { supabase }) => {
      const guest = await guestOf(supabase, d);
      must(
        await supabase.rpc("walk_in", {
          p_id: d.id,
          p_guest: guest,
          p_until: d.until,
          p_day_use: d.day_use,
          p_rooms: d.rooms,
          p_adults: d.adults,
          p_children: d.children,
          p_note: orNull(d.note),
          p_company: orNull(d.company),
        }),
      );
      if (d.id_number && d.id_kind)
        must(
          await supabase.rpc("save_id", {
            p_guest: guest,
            p_kind: d.id_kind,
            p_number: d.id_number,
          }),
        );
      redirect(`/bookings/${d.id}?new=in`);
    },
  );
}

const id = z.uuid();
const PAGES = ["/"];

export async function changeDates(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: DESK,
      schema: z.object({
        id,
        from: isoDate("the day of arrival"),
        until: isoDate("the day of leaving"),
      }),
      revalidate: PAGES,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("change_dates", { p_id: d.id, p_from: d.from, p_until: d.until }));
      return "The days are changed.";
    },
  );
}

export async function moveRoom(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: DESK,
      schema: z.object({ id, room: uuid("a room"), price: z.enum(["agreed", "new"]) }),
      revalidate: PAGES,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("move_room", {
          p_id: d.id,
          p_room: d.room,
          p_new_price: d.price === "new",
        }),
      );
      return "Moved.";
    },
  );
}

export async function cancelBooking(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: DESK,
      schema: z.object({ id, room: z.uuid().optional(), reason: requiredText("why", 300) }),
      revalidate: PAGES,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("cancel_booking", {
          p_booking: d.id,
          p_room: orNull(d.room),
          p_reason: d.reason,
        }),
      );
      return "Cancelled. The nights are free again.";
    },
  );
}

export async function markNoShow(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: DESK, schema: z.object({ id }), revalidate: PAGES },
    async (d, { supabase }) => {
      must(await supabase.rpc("mark_no_show", { p_booking: d.id }));
      return "Written down. The nights are free again.";
    },
  );
}

export async function saveDetails(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: DESK,
      schema: z.object({
        id,
        adults: whole("how many adults", 1, 200),
        children: whole("how many children", 0, 200),
        arrives_at: optionalTime,
        note: optionalText,
      }),
      revalidate: PAGES,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("save_booking_details", {
          p_id: d.id,
          p_adults: d.adults,
          p_children: d.children,
          p_arrives: orNull(d.arrives_at),
          p_note: orNull(d.note),
        }),
      );
    },
  );
}

export async function saveRoomGuest(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: DESK,
      schema: z.object({ id, name: z.string().trim().max(120).transform(tidyName) }),
      revalidate: PAGES,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("save_room_guest", { p_id: d.id, p_name: d.name }));
    },
  );
}

export async function addRoom(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: DESK,
      schema: z.object({
        id,
        type: uuid("a room type"),
        from: isoDate("the day of arrival"),
        until: isoDate("the day of leaving"),
        name: z.string().trim().max(120).transform(tidyName),
      }),
      revalidate: PAGES,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("add_room_to_booking", {
          p_booking: d.id,
          p_from: d.from,
          p_until: d.until,
          p_type: d.type,
          p_room: orNull<string>(null),
          p_guest: d.name,
        }),
      );
      return "The room is added.";
    },
  );
}
