"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { must, runAction, uuid } from "@/lib/action";
import { MANAGER } from "@/lib/roles";
import { words } from "@/words";

const W = words.days;

const placesSchema = z
  .object({
    shop: uuid(),
    names: z
      .string()
      .transform((text, ctx) => {
        try {
          return JSON.parse(text) as unknown;
        } catch {
          ctx.addIssue({ code: "custom", message: W.missing });
          return z.NEVER;
        }
      })
      .pipe(
        z
          .array(z.object({ kind: z.enum(["group", "way", "tax"]), code: z.string().max(140) }))
          .min(1)
          .max(500),
      ),
    book_goods: z.string().optional(),
  })
  // The account of each name: place_0, place_1 and so on.
  .catchall(z.unknown())
  .superRefine((v, ctx) => {
    v.names.forEach((_name, i) => {
      if (!z.uuid().safeParse(v[`place_${i}`]).success)
        ctx.addIssue({ code: "custom", path: [`place_${i}`], message: W.missing });
    });
  });

/** Where the names of a shop belong; the days that waited for it are booked (FIN-90). */
export async function placeNames(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    { roles: MANAGER, schema: placesSchema, revalidate: ["/"] },
    async (d, { supabase }) => {
      const booked = must(
        await supabase.rpc("place_day_names", {
          p_shop_id: d.shop,
          p_places: d.names.map((n, i) => ({
            ...n,
            [n.kind === "tax" ? "tax" : "account"]: String(d[`place_${i}`]),
          })),
          p_book_goods: d.book_goods === "on",
        }),
      );
      return W.saved(Number(booked));
    },
  );
}

export async function bookDay(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    {
      roles: MANAGER,
      schema: z.object({ id: uuid(), today: z.string().optional() }),
      revalidate: ["/"],
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("book_day", { p_id: d.id, p_today: d.today === "true" }));
      return W.booked;
    },
  );
}
