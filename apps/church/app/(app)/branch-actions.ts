"use server";

import type { FormState } from "@corex/product/form-state";
import { rows } from "@corex/product/queries";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { must, runAction, uuid } from "@/lib/action";
import { BRANCH_COOKIE, getBranches } from "@/lib/branches";
import { OFFICE } from "@/lib/roles";
import { checkbox } from "@/lib/schemas";

const YEAR = 60 * 60 * 24 * 365;

/**
 * Remembers which branch this browser looks at. It only narrows what is shown: the database
 * still decides what somebody may see, and a branch that is not theirs is ignored.
 */
export async function chooseBranch(id: string | null): Promise<void> {
  const { all } = await getBranches();
  const store = await cookies();
  if (id !== null && all.some((b) => b.id === id))
    store.set(BRANCH_COOKIE, id, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: YEAR,
    });
  else store.delete(BRANCH_COOKIE);
  revalidatePath("/", "layout");
}

/** Asks another branch to receive a member. */
export async function askMove(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OFFICE,
      schema: z.object({
        member: uuid("a member"),
        to: z.uuid({ error: "Choose a branch" }),
        family: checkbox,
      }),
      revalidate: ["/", "/members"],
    },
    async (d, { supabase }) => {
      const asked = rows(
        await supabase.rpc("ask_move", { p_member: d.member, p_to: d.to, p_family: d.family }),
      );
      return asked === 1
        ? "Asked. The other branch accepts, then they have moved."
        : `Asked for ${asked} people. The other branch accepts each of them.`;
    },
  );
}

const moveField = { move: uuid("a member") };

/** The branch that receives the member says yes or no. */
export async function answerMove(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OFFICE,
      schema: z.object({ ...moveField, accept: z.enum(["yes", "no"]) }),
      revalidate: ["/", "/members"],
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("answer_move", { p_move: d.move, p_accept: d.accept === "yes" }));
      return d.accept === "yes" ? "Welcome. They are in this branch now." : "Refused.";
    },
  );
}

export async function cancelMove(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OFFICE, schema: z.object(moveField), revalidate: ["/", "/members"] },
    async (d, { supabase }) => {
      must(await supabase.rpc("cancel_move", { p_move: d.move }));
      return "Taken back.";
    },
  );
}
