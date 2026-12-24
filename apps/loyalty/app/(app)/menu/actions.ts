"use server";

import type { FormState } from "@corex/product/form-state";
import { rows } from "@corex/product/queries";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { AskResult } from "@/app/(guest)/menu-actions";
import {
  ActionError,
  dbMessage,
  must,
  optionalText,
  requiredText,
  runAction,
  uuid,
} from "@/lib/action";
import { answerQuestion, askSchema } from "@/lib/assistant/answer";
import { assistantSetting } from "@/lib/assistant/setting";
import { countLiveAnswer } from "@/lib/guest";
import { ALLERGENS, contradiction, TAGS } from "@/lib/menu";
import { staffMenu } from "@/lib/menu-data";
import { readOptions } from "@/lib/options";
import { getSettings } from "@/lib/org";
import { MANAGER, STAFF } from "@/lib/roles";
import { amountField } from "@/lib/schemas";
import { requireRoles } from "@/lib/session";

/** Ticked boxes with one name: none, one or several. */
const ticked = <T extends string>(allowed: readonly [T, ...T[]] | T[]) =>
  z
    .union([z.string(), z.array(z.string())])
    .optional()
    .transform((v) => allowed.filter((a) => (Array.isArray(v) ? v : [v]).includes(a)));

const itemSchema = z.object({
  name: requiredText("a name", 80),
  section: requiredText("where it belongs", 40),
  price: amountField("Enter the price, for example 5.50", { zero: true }),
  description: optionalText.refine((v) => (v?.length ?? 0) <= 300, "Use at most 300 characters"),
  tags: ticked(TAGS),
  allergens: ticked(ALLERGENS),
});

function checked(d: z.infer<typeof itemSchema>) {
  const wrong = contradiction(d.tags, d.allergens);
  if (wrong) throw new ActionError(wrong);
  const { price, ...rest } = d;
  return { ...rest, price_minor: price };
}

const saveError = (error: { code?: string; message: string }, name: string) =>
  new ActionError(error.code === "23505" ? `${name} is already on the list.` : dbMessage(error));

export async function addItem(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: MANAGER, schema: itemSchema, revalidate: ["/menu"] },
    async (d, { supabase }) => {
      const item = checked(d);
      const last = must(
        await supabase
          .from("menu_items")
          .select("position")
          .order("position", { ascending: false })
          .limit(1),
      );
      const { error } = await supabase
        .from("menu_items")
        .insert({ ...item, position: (last[0]?.position ?? 0) + 1 });
      if (error) throw saveError(error, item.name);
      return `${item.name} added. Add the next one, or go back to the list.`;
    },
  );
}

export async function saveItem(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: MANAGER, schema: itemSchema.extend({ id: uuid() }), revalidate: ["/menu"] },
    async ({ id, ...d }, { supabase }) => {
      const item = checked(d);
      const { data, error } = await supabase
        .from("menu_items")
        .update(item)
        .eq("id", id)
        .select("id");
      if (error) throw saveError(error, item.name);
      if (data.length === 0) throw new ActionError("This item was not found.");
      return "Saved.";
    },
  );
}

export async function removeItem(_previous: FormState, formData: FormData): Promise<FormState> {
  const result = await runAction(
    formData,
    { roles: MANAGER, schema: z.object({ id: uuid() }), revalidate: ["/menu"] },
    async ({ id }, { supabase }) => {
      must(await supabase.from("menu_items").update({ active: false }).eq("id", id));
    },
  );
  if (result.status === "success") redirect("/menu");
  return result;
}

/** Sold out or back again; every member of staff may say so. */
export async function setAvailable(id: string, available: boolean): Promise<FormState> {
  const formData = new FormData();
  formData.set("id", id);
  formData.set("available", String(available));
  return runAction(
    formData,
    {
      roles: STAFF,
      schema: z.object({ id: uuid(), available: z.enum(["true", "false"]) }),
      revalidate: ["/menu"],
    },
    async (d, { supabase }) => {
      const { error } = await supabase.rpc("set_menu_available", {
        p_item: d.id,
        p_available: d.available === "true",
      });
      if (error) throw new ActionError(dbMessage(error));
    },
  );
}

/** The assistant as guests see it, for the owner and managers to try. */
export async function tryAssistant(input: unknown): Promise<AskResult> {
  const { supabase } = await requireRoles(MANAGER);
  const parsed = askSchema.safeParse(input);
  if (!parsed.success) return { error: "Type a shorter question." };
  const [settings, menu] = await Promise.all([getSettings(), staffMenu(supabase).then(rows)]);
  const business = {
    orgName: settings.orgName,
    currency: settings.baseCurrency,
    options: readOptions(settings.config),
  };
  const { question, history } = parsed.data;
  return {
    answer: await answerQuestion(
      question,
      history,
      assistantSetting(business, menu, null),
      countLiveAnswer,
    ),
  };
}
