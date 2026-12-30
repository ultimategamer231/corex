"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { must, runAction, uuid } from "@/lib/action";
import { MANAGER, RECORDERS } from "@/lib/roles";
import { saveAndOpen } from "@/lib/save-and-open";
import { words } from "@/words";

const W = words.attention;
const text = (max: number) => z.string().trim().max(max).optional();
const tick = z.literal("on").optional();
const workSchema = z.object({
  id: uuid(),
  date: text(10),
  due: text(10),
  number: text(60),
  account: text(36),
  renumber: tick,
  total: tick,
  sure: tick,
});

/** Books work that waited, with what the office corrected. It is booked once, whoever presses. */
export async function bookWork(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    workSchema,
    async ({ id, renumber, total, sure, ...change }, { supabase }) => {
      must(
        await supabase
          .rpc("book_waiting_work", {
            p_id: id,
            p_change: {
              ...change,
              renumber: renumber === "on",
              total: total === "on",
              sure: sure === "on",
            },
          })
          .then(({ error }) => ({ data: true, error })),
      );
      return `/attention/${id}?done=booked`;
    },
    MANAGER,
  );
}

const reasonSchema = z.object({
  id: uuid(),
  reason: z.string().trim().min(3, W.errors.reason).max(500),
});
export async function leaveOut(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    reasonSchema,
    async ({ id, reason }, { supabase }) => {
      const { error } = await supabase.rpc("put_work_aside", { p_id: id, p_reason: reason });
      must({ data: true, error });
      return `/attention/${id}?done=aside`;
    },
    MANAGER,
  );
}

/** "Was this the same payment?" Taken back when it was (FIN-41). */
export async function answerPayment(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    z.object({ id: uuid(), same: z.enum(["yes", "no"]) }),
    async ({ id, same }, { supabase }) => {
      const { error } = await supabase.rpc("answer_work_question", {
        p_id: id,
        p_same: same === "yes",
      });
      must({ data: true, error });
      return `/attention/${id}?done=${same === "yes" ? "back" : "kept"}`;
    },
    MANAGER,
  );
}

/** One of two values for the same field: the one in use stays, or the other one is used. */
export async function settleConflict(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    {
      roles: MANAGER,
      schema: z.object({ id: uuid(), use: z.enum(["yes", "no"]) }),
      revalidate: ["/"],
    },
    async ({ id, use }, { supabase }) => {
      const { error } = await supabase.rpc("settle_conflict", { p_id: id, p_use: use === "yes" });
      must({ data: true, error });
      return use === "yes" ? W.used : W.keptIt;
    },
  );
}

/** The other version of a draft was looked at and is not needed (FIN-41). */
export async function dropVersion(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    { roles: RECORDERS, schema: z.object({ id: uuid() }), revalidate: ["/"] },
    async ({ id }, { supabase }) => {
      const { error } = await supabase.rpc("settle_draft_version", { p_id: id });
      must({ data: true, error });
      return W.versions.dropped;
    },
  );
}
