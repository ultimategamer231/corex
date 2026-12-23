"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { getAdminSupabase } from "@/lib/supabase";

/** The link in a text message (CHU-17). Its secret is all it takes; nobody signs in. */
export async function stopMessages(_previous: FormState, formData: FormData): Promise<FormState> {
  const token = z.uuid().safeParse(formData.get("token"));
  if (token.success) {
    const { data, error } = await getAdminSupabase().rpc("stop_by_link", { p_token: token.data });
    if (error) return { status: "error", message: "That did not work. Please try again." };
    if (data)
      return { status: "success", message: "Done. You will not get messages from us again." };
  }
  return { status: "error", message: "This link does not work any more." };
}
