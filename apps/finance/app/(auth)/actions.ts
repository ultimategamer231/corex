"use server";

import type { FormState } from "@corex/product/form-state";
import { auth } from "@/lib/sign-in";

export async function signIn(_previous: FormState, formData: FormData): Promise<FormState> {
  return auth.signIn(formData);
}

/** One-click sign-in and role changes, in the public demos only. */
export async function enterDemo(slug: string, next?: string): Promise<FormState> {
  return auth.enterDemo(slug, next);
}

export async function signOut(): Promise<void> {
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
