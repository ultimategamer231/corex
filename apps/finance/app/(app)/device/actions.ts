"use server";

import { randomBytes } from "node:crypto";
import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { must, runAction } from "@/lib/action";
import { booksOnDevice, setDeviceSecret } from "@/lib/books/server";
import { OWNER } from "@/lib/roles";
import { words } from "@/words";

const schema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1, words.device.problems.name).max(60),
});

/** Allows this device to keep the books. The browser holds the secret where no script reads it. */
export async function allowDevice(_p: FormState, form: FormData): Promise<FormState> {
  if (!booksOnDevice()) return { status: "error", message: words.device.problems.allow };
  return runAction(form, { roles: OWNER, schema, revalidate: [] }, async (d, { supabase }) => {
    const secret = randomBytes(32).toString("base64url");
    const series = must(
      await supabase.rpc("allow_device", { p_id: d.id, p_name: d.name, p_secret: secret }),
    );
    await setDeviceSecret(secret);
    return { status: "success", data: { id: d.id, name: d.name, series } };
  });
}
