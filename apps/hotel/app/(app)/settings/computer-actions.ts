"use server";

import type { FormState } from "@corex/product/form-state";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";
import { must, orNull, requiredText, runAction } from "@/lib/action";
import { DESK_COOKIE, DESK_COOKIE_DAYS } from "@/lib/desk-cookie";
import { OWNER } from "@/lib/roles";

/** This browser becomes a front desk computer. Its secret is only in its own cookie. */
export async function addComputer(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OWNER,
      schema: z.object({ name: requiredText("a name for this computer", 60) }),
      revalidate: ["/"],
      demoBlocked: true,
    },
    async ({ name }, { supabase }) => {
      const secret = randomBytes(32).toString("hex");
      const number = must(await supabase.rpc("add_computer", { p_name: name, p_secret: secret }));
      (await cookies()).set(DESK_COOKIE, secret, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: DESK_COOKIE_DAYS * 24 * 60 * 60,
      });
      return `Done. Its receipts without internet begin with D${number}.`;
    },
  );
}

export async function removeComputer(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: z.object({ id: z.uuid() }), revalidate: ["/"], demoBlocked: true },
    async ({ id }, { supabase }) => {
      must(await supabase.rpc("remove_computer", { p_id: id }));
      return "Removed.";
    },
  );
}

export async function saveKeptRooms(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OWNER,
      schema: z.object({
        count: z
          .literal("")
          .transform(() => null)
          .or(z.coerce.number({ error: "Enter a whole number" }).int().min(0).max(50)),
      }),
      revalidate: ["/"],
      demoBlocked: true,
    },
    async ({ count }, { supabase }) => {
      must(await supabase.rpc("save_kept_rooms", { p_count: orNull(count) }));
      return "Saved. The computers follow within a minute.";
    },
  );
}
