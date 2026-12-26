"use server";

import { appAddress } from "@corex/product/address";
import { newSecret, secretHash } from "@corex/product/device-secret";
import type { FormState } from "@corex/product/form-state";
import { whyNotSaved } from "@corex/product/subscription";
import { z } from "zod";
import { dbMessage, must, runAction, uuid } from "@/lib/action";
import { DESK } from "@/lib/roles";
import { checkbox } from "@/lib/schemas";
import { requireRoles } from "@/lib/session";

/** A link that opens this booking on the guest's phone, once (HOT-18). Only its hash is kept. */
export async function makeGuestLink(
  booking: string,
): Promise<{ link: string } | { error: string }> {
  const { supabase } = await requireRoles(DESK);
  const stop = await whyNotSaved();
  if (stop) return { error: stop };
  if (!z.uuid().safeParse(booking).success) return { error: "Open the booking again." };
  const code = newSecret();
  const { error } = await supabase.rpc("make_guest_link", {
    p_booking: booking,
    p_hash: secretHash(code),
  });
  if (error) return { error: dbMessage(error) };
  return { link: `${await appAddress()}/book/open/${code}` };
}

/** The guest of a booking from the page is somebody the hotel already knows. */
export async function sameGuest(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: DESK,
      schema: z.object({ booking: uuid("a booking"), guest: uuid("a guest") }),
      revalidate: ["/"],
    },
    async ({ booking, guest }, { supabase }) => {
      must(await supabase.rpc("same_guest", { p_booking: booking, p_guest: guest }));
      return "Saved. The booking is with the past stays now.";
    },
  );
}

export async function setMaySign(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: DESK,
      schema: z.object({ booking: uuid("a booking"), may: checkbox }),
      revalidate: ["/"],
    },
    async ({ booking, may }, { supabase }) => {
      must(await supabase.rpc("set_may_sign", { p_booking: booking, p_may: may }));
      return "Saved.";
    },
  );
}
