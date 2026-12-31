"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { runAction, uuid } from "@/lib/action";
import { priceOf } from "@/lib/amounts";
import { besideFields, mustAt } from "@/lib/at-field";
import { getBusiness } from "@/lib/business";
import { amountIn, contactOf, currencyOf, FieldError } from "@/lib/entries";
import { requirePart } from "@/lib/parts";
import { MANAGER } from "@/lib/roles";
import { saveAndOpen } from "@/lib/save-and-open";
import { readSource } from "@/lib/things";
import { changeThingSchema, leaveSchema, thingSchema } from "@/lib/things-schema";
import { words } from "@/words";

const W = words.things;

/** An amount that may be nothing. */
function orNothing(field: string, typed: string, currency: string, country: string): number {
  const minor = typed ? priceOf(typed, currency, country) : 0;
  if (minor === null) throw new FieldError(field, W.errors.end);
  return minor;
}

/** Something that stands in the books goes on the list (FIN-109). */
export async function listThing(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    thingSchema,
    async (d, { supabase, country }) => {
      await requirePart("things");
      const { main_currency: main } = await getBusiness();
      const p = {
        ...readSource(d.source),
        name: d.name,
        code: d.code,
        place: d.place,
        note: d.note,
        branch: d.branch,
        bought_on: d.bought_on,
        cost: amountIn("cost", d.cost, main, country),
        end: d.months ? orNothing("end", d.end, main, country) : 0,
        before: orNothing("before", d.before, main, country),
        months: d.months,
        first_month: d.first,
      };
      mustAt(await supabase.rpc("list_thing", { p_id: d.id, p }), {
        name: "name",
        cost: "cost",
        end: "end",
        before: "before",
        months: "long",
        first_month: "first",
      });
      return `/owned/${d.id}?done=saved`;
    },
    MANAGER,
  );
}

export async function changeThing(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    { roles: MANAGER, schema: changeThingSchema, revalidate: ["/"] },
    (d, { supabase }) =>
      besideFields(async () => {
        await requirePart("things");
        const { main_currency: main, country } = await getBusiness();
        const { id, end, ...rest } = d;
        const p = { ...rest, end: orNothing("end", end, main, country) };
        mustAt(await supabase.rpc("change_thing", { p_id: id, p }), {
          name: "name",
          end: "end",
          months: "months",
        });
        return W.changed;
      }),
  );
}

/** Sold, or gone (FIN-110). Money that came at once is written down with it. */
export async function leaveThing(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    leaveSchema,
    async (d, { supabase, country }) => {
      await requirePart("things");
      const now = d.what === "sold" && d.paid === "now";
      const currency = now ? await currencyOf(supabase, d.account, "account") : "";
      const contact = now
        ? await contactOf(supabase, {
            id: d.id,
            counterparty_id: d.party_id,
            contact_name: d.party_name,
            type: "income",
          })
        : undefined;
      const p = {
        what: d.what,
        day: d.day,
        reason: d.reason,
        ...(now
          ? {
              money: {
                id: d.money_id,
                account: d.account,
                amount: amountIn("amount", d.amount, currency, country),
                contact: contact ?? null,
                reference: d.reference,
                rate: d.fx_rate ? Number(d.fx_rate) : null,
                divides: d.fx_divides,
              },
            }
          : {}),
      };
      mustAt(await supabase.rpc("end_thing", { p_id: d.id, p }), {
        day: "day",
        what: "what",
        reason: "reason",
        amount: "amount",
      });
      return `/owned/${d.id}?done=left`;
    },
    MANAGER,
  );
}

/** Takes it off the list, or takes its sale back. */
export async function undoThing(_p: FormState, form: FormData): Promise<FormState> {
  const reason = words.selling.errors.reason;
  const schema = z.object({
    id: uuid(),
    back: z.enum(["yes", "no"]),
    reason: z.string({ error: reason }).trim().min(1, reason).max(500),
  });
  return runAction(form, { roles: MANAGER, schema, revalidate: ["/"] }, (d, { supabase }) =>
    besideFields(async () => {
      mustAt(await supabase.rpc("undo_thing", { p_id: d.id, p_reason: d.reason }), {
        reason: "reason",
      });
      return d.back === "yes" ? W.wasBack : W.undone;
    }),
  );
}
