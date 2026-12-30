"use server";

import { isAnyCurrency } from "@corex/core/money-any";
import type { FormState } from "@corex/product/form-state";
import { redirect } from "next/navigation";
import { z } from "zod";
import { must, runAction } from "@/lib/action";
import { isCountry } from "@/lib/countries";
import { OWNER } from "@/lib/roles";
import { words } from "@/words";

const E = words.start.errors;
const startSchema = z.object({
  kind: z.enum(["shop", "services", "restaurant", "transport", "ngo"], { error: E.kind }),
  country: z.string({ error: E.country }).refine(isCountry, E.country),
  currency: z.string({ error: E.currency }).refine(isAnyCurrency, E.currency),
  time_zone: z
    .string({ error: E.timeZone })
    .refine((v) => Intl.supportedValuesOf("timeZone").includes(v), E.timeZone),
  year_start: z.coerce.number({ error: E.month }).int().min(1, E.month).max(12, E.month),
  first_day: z.string({ error: E.day }).regex(/^\d{4}-\d{2}-\d{2}$/, E.day),
});

/** The first questions of a new business; the database checks them again. */
export async function startBooks(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: startSchema, demoBlocked: true, revalidate: ["/"] },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("start_books", {
          p_kind: d.kind,
          p_country: d.country,
          p_currency: d.currency,
          p_time_zone: d.time_zone,
          p_year_first_month: d.year_start,
          p_books_start: d.first_day,
        }),
      );
      redirect("/");
    },
  );
}
