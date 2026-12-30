"use server";

import { randomBytes } from "node:crypto";
import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { must, runAction } from "@/lib/action";
import { setDeviceSecret } from "@/lib/books/server";
import { RECORDERS } from "@/lib/roles";
import { words } from "@/words";

const { nameError } = words.device.start;
const schema = z.object({
  id: z.uuid(),
  name: z.string({ error: nameError }).trim().min(1, nameError).max(60),
});
const added = z.object({ state: z.enum(["asked", "allowed"]) });

/**
 * This browser asks to keep the books. The Owner's own device may do it at once; for everybody
 * else the Owner answers. The secret stays where no script of a page can read it.
 */
export async function askDevice(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(form, { roles: RECORDERS, schema, revalidate: [] }, async (d, { supabase }) => {
    const secret = randomBytes(32).toString("base64url");
    const device = added.parse(
      must(await supabase.rpc("add_device", { p_id: d.id, p_name: d.name, p_secret: secret })),
    );
    await setDeviceSecret(secret);
    return { status: "success", data: { id: d.id, name: d.name, state: device.state } };
  });
}
