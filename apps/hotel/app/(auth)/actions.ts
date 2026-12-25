"use server";

import type { FormState } from "@corex/product/form-state";
import { cookies } from "next/headers";
import { orNull } from "@/lib/action";
import { DESK_COOKIE } from "@/lib/desk-cookie";
import { auth } from "@/lib/sign-in";
import { getSupabase } from "@/lib/supabase";

export async function signIn(_previous: FormState, formData: FormData): Promise<FormState> {
  return auth.signIn(formData);
}

/** One-click sign-in and role changes, in the public demos only. */
export async function enterDemo(slug: string, next?: string): Promise<FormState> {
  return auth.enterDemo(slug, next);
}

export async function signOut(): Promise<void> {
  // The copy of today has just been removed from this computer (lib/offline), so the rooms of
  // guests who were moved no longer wait for it. What is not sent yet still counts.
  if ((await cookies()).has(DESK_COOKIE)) {
    const supabase = await getSupabase();
    await supabase.rpc("desk_signal", {
      p_version: orNull<number>(null),
      p_day: orNull<string>(null),
      p_waiting: orNull<number>(null),
    });
  }
  return auth.signOut();
}

export async function requestPasswordReset(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  return auth.requestPasswordReset(formData);
}

export async function updatePassword(_previous: FormState, formData: FormData): Promise<FormState> {
  return auth.updatePassword(formData);
}
