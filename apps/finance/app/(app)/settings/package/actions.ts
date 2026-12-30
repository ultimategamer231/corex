"use server";

import type { FormState } from "@corex/product/form-state";
import { cookies } from "next/headers";
import { z } from "zod";
import { must, runAction } from "@/lib/action";
import { demoInstance } from "@/lib/demo";
import { PACKAGE_COOKIE } from "@/lib/parts";
import { OWNER } from "@/lib/roles";
import { words } from "@/words";

const W = words.package;

/** Hides a part nobody uses, or takes it back into the menu. */
export async function setPart(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OWNER,
      schema: z.object({
        id: z.enum(Object.keys(W.parts) as (keyof typeof W.parts)[]),
        on: z.enum(["yes", "no"]),
      }),
      revalidate: ["/"],
      demoBlocked: true,
    },
    async (d, { supabase }) => {
      const { error } = await supabase.rpc("set_feature", { p_id: d.id, p_on: d.on === "yes" });
      must({ data: true, error });
      return (d.on === "yes" ? W.wasShown : W.wasHidden)(W.parts[d.id].name);
    },
  );
}

/** A visitor of the demo looks at another package: a cookie, which only the demo reads. */
export async function tryPackage(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OWNER,
      schema: z.object({ name: z.enum(["basic", "business", "ngo"]) }),
      revalidate: ["/"],
    },
    async (d) => {
      if (demoInstance())
        (await cookies()).set(PACKAGE_COOKIE, d.name, {
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
          path: "/",
        });
      return W.try.now(W.names[d.name]);
    },
  );
}
