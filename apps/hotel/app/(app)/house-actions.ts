"use server";

import type { FormState } from "@corex/product/form-state";
import { rows } from "@corex/product/queries";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ID_KINDS } from "@/lib/bookings";
import { isoDate, must, orNull, requiredText, runAction } from "@/lib/action";
import { CLEANERS, DESK, OFFICE, OWNER } from "@/lib/roles";
import { idNumber, keyOf } from "@/lib/schemas";
import { requireRoles } from "@/lib/session";

const ALL_PAGES = ["/"];

const checkInSchema = z.object({
  booking: z.uuid(),
  room: z.uuid().optional(),
  guest: z.uuid(),
  id_kind: z.enum(keyOf(ID_KINDS)).optional(),
  id_number: idNumber,
});

export async function checkIn(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: DESK, schema: checkInSchema, revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      must(await supabase.rpc("check_in", { p_booking: d.booking, p_room: orNull(d.room) }));
      if (d.id_number && d.id_kind)
        must(
          await supabase.rpc("save_id", {
            p_guest: d.guest,
            p_kind: d.id_kind,
            p_number: d.id_number,
          }),
        );
      redirect(`/bookings/${d.booking}?new=in`);
    },
  );
}

export async function setRoomState(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: CLEANERS,
      schema: z.object({ id: z.uuid(), state: z.enum(["clean", "dirty", "cleaning"]) }),
      revalidate: ALL_PAGES,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("set_room_state", { p_room: d.id, p_state: d.state }));
    },
  );
}

export async function freeTonightAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    formData,
    { roles: DESK, schema: z.object({ id: z.uuid() }), revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      must(await supabase.rpc("free_tonight", { p_room: d.id }));
      return "The room is free for tonight.";
    },
  );
}

const placeSchema = (what: string, max: number) =>
  z
    .object({
      id: z.uuid(),
      room: z.union([z.uuid(), z.literal("")]),
      place: z.string().trim().max(80, "Use at most 80 characters").optional(),
      what: requiredText(what, max),
    })
    .refine((d) => d.room !== "" || Boolean(d.place), {
      path: ["place"],
      message: "Write down where it is",
    });

export async function reportProblem(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: CLEANERS, schema: placeSchema("what is wrong", 300), revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("report_problem", {
          p_id: d.id,
          p_room: orNull(d.room || null),
          p_place: orNull(d.place),
          p_what: d.what,
        }),
      );
      return "Reported. The front desk sees it now.";
    },
  );
}

export async function foundThing(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: CLEANERS, schema: placeSchema("what you found", 200), revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("found_thing", {
          p_id: d.id,
          p_room: orNull(d.room || null),
          p_place: orNull(d.place),
          p_what: d.what,
          p_kept_at: "",
        }),
      );
      return "Written down. Bring it to the front desk.";
    },
  );
}

export async function setFixer(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: DESK,
      schema: z.object({ id: z.uuid(), fixer: z.string().trim().max(120).optional() }),
      revalidate: ALL_PAGES,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("set_fixer", { p_id: d.id, p_fixer: d.fixer ?? "" }));
      return "Saved.";
    },
  );
}

export async function closeRoom(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OFFICE,
      schema: z.object({ id: z.uuid(), until: isoDate("the day it can be used again") }),
      revalidate: ALL_PAGES,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("close_room", { p_id: d.id, p_until: d.until }));
      return "Nobody can book the room on these nights.";
    },
  );
}

export async function finishRepair(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: DESK,
      schema: z.object({ id: z.uuid(), reason: z.string().trim().max(300).optional() }),
      revalidate: ALL_PAGES,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("finish_repair", { p_id: d.id, p_note: orNull(d.reason) }));
      return "Written down as repaired.";
    },
  );
}

/** Opening the number is written down in the activity log (HOT-13). */
export async function showId(guest: string): Promise<{ kind: string; number: string } | null> {
  const { supabase } = await requireRoles(DESK);
  const [found] = rows(await supabase.rpc("show_id", { p_guest: z.uuid().parse(guest) }));
  return found ?? null;
}

export async function saveId(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: DESK,
      schema: z.object({
        id: z.uuid(),
        id_kind: z.enum(keyOf(ID_KINDS)),
        id_number: idNumber,
      }),
      revalidate: ALL_PAGES,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("save_id", {
          p_guest: d.id,
          p_kind: d.id_kind,
          p_number: d.id_number ?? "",
        }),
      );
      return d.id_number ? "The ID number is saved." : "The ID number is removed.";
    },
  );
}

export async function forgetGuest(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: z.object({ id: z.uuid() }), revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      must(await supabase.rpc("forget_guest", { p_guest: d.id }));
      redirect("/guests");
    },
  );
}
