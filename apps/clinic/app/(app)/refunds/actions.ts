"use server";

import type { FormState } from "@corex/product/form-state";
import { money } from "@corex/product/format";
import { optionalText, requiredText, uuid } from "@corex/product/fields";
import { z } from "zod";
import { must, runAction } from "@/lib/action";
import { ADMIN } from "@/lib/roles";

const PAGES = ["/refunds", "/billing", "/products", "/patients", "/queue", "/my-patients", "/"];

/** Approving is giving the money back: whoever asked or took it cannot (CLN-30). */
export async function approveRefund(_p: FormState, formData: FormData): Promise<FormState> {
  const schema = z.object({ id: uuid(), currency: z.enum(["USD", "LRD"]), note: optionalText });
  return runAction(
    formData,
    { roles: ADMIN, schema, revalidate: PAGES },
    async (d, { supabase }) => {
      const back = must(
        await supabase.rpc("decide_refund", {
          p_refund_id: d.id,
          p_approve: true,
          p_note: d.note ?? undefined,
        }),
      );
      return Number(back) > 0
        ? `Approved. The cashier gives ${money(back, d.currency)} back.`
        : "Approved. The bill is corrected.";
    },
  );
}

export async function refuseRefund(_p: FormState, formData: FormData): Promise<FormState> {
  const schema = z.object({ id: uuid(), reason: requiredText("why not", 500) });
  return runAction(
    formData,
    { roles: ADMIN, schema, revalidate: PAGES },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("decide_refund", {
          p_refund_id: d.id,
          p_approve: false,
          p_note: d.reason,
        }),
      );
      return "Refused. The cashier sees why.";
    },
  );
}
