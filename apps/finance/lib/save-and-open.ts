import type { FormState } from "@corex/product/form-state";
import { redirect } from "next/navigation";
import type { z } from "zod";
import { runAction } from "./action";
import { getBusiness } from "./business";
import { FieldError, fieldState } from "./entries";
import { RECORDERS, type Role } from "./roles";
import type { FinanceDb } from "./supabase";

type Work<T> = (
  d: T,
  ctx: { supabase: FinanceDb; country: string; userId: string },
) => Promise<string>;

/**
 * Runs a save and opens the page it answers with; what is wrong with a field is shown beside
 * it. Staff may sell or write down bills when the Owner allows it, which the database checks.
 */
export async function saveAndOpen<T>(
  form: FormData,
  schema: z.ZodType<T>,
  save: Work<T>,
  roles: readonly Role[] = RECORDERS,
): Promise<FormState> {
  let page: string | null = null;
  const result = await runAction(
    form,
    { roles, schema, revalidate: ["/"] },
    async (d, { supabase, member }) => {
      const { country } = await getBusiness();
      try {
        page = await save(d, { supabase, country, userId: member.userId });
      } catch (error) {
        if (error instanceof FieldError) return fieldState(error);
        throw error;
      }
    },
  );
  if (page && result.status === "success") redirect(page);
  return result;
}
