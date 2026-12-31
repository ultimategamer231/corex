"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { runAction, uuid } from "@/lib/action";
import { minorOf, priceOf } from "@/lib/amounts";
import { besideFields, mustAt } from "@/lib/at-field";
import { getBusiness } from "@/lib/business";
import { amountIn, contactOf, currencyOf, FieldError } from "@/lib/entries";
import { allowSchema, backSchema, finishSchema, grantSchema, rateSchema } from "@/lib/grant-schema";
import { requirePart } from "@/lib/parts";
import { MANAGER, OWNER_ONLY } from "@/lib/roles";
import { saveAndOpen } from "@/lib/save-and-open";
import { words } from "@/words";

const W = words.grants;
const E = W.errors;

/** A grant with its budget, or a gift for one purpose (FIN-60). */
export async function saveGrant(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    grantSchema,
    async (d, { supabase, country }) => {
      await requirePart("grants");
      const { main_currency: main } = await getBusiness();
      const amount = d.amount ? minorOf(d.amount, d.currency, country) : null;
      if (d.amount && amount === null) throw new FieldError("amount", E.amountWrong);
      const lines =
        d.kind === "gift"
          ? []
          : d.lines.map((l) => {
              const minor = priceOf(l.amount || "0", d.currency, country);
              if (minor === null) throw new FieldError("lines", E.lineAmount);
              return { name: l.name, amount: minor, accounts: l.accounts };
            });
      const donor = await contactOf(supabase, {
        id: d.id,
        counterparty_id: d.donor,
        contact_name: d.donor_name,
        type: "income",
      });
      const p = {
        kind: d.kind,
        name: d.name,
        code: d.code,
        purpose: d.purpose,
        contact: donor ?? null,
        currency: d.currency,
        amount,
        starts_on: d.starts_on,
        ends_on: d.ends_on,
        report_on: d.report_on,
        account: d.account,
        counts: d.counts,
        income_account: d.income,
        lines,
        projects: d.projects,
        ...(d.seen === undefined ? {} : { seen: d.seen }),
        ...(d.currency !== main && d.rate
          ? { rate: Number(d.rate), divides: d.rate_divides, rate_from: d.rate_from }
          : {}),
      };
      mustAt(await supabase.rpc("save_grant", { p_id: d.id, p }), {
        name: "name",
        amount: "amount",
        ends_on: "ends_on",
        currency: "currency",
        contact: "donor",
        account: "account",
        lines: "lines",
        income_account: "income",
        booked: "counts",
        rate: "rate",
        projects: "projects",
      });
      return `/grants/${d.id}?done=saved`;
    },
    MANAGER,
  );
}

export async function saveGrantRate(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    { roles: MANAGER, schema: rateSchema, revalidate: ["/"] },
    (d, { supabase }) =>
      besideFields(async () => {
        await requirePart("grants");
        const { error } = await supabase.rpc("save_grant_rate", {
          p_grant_id: d.id,
          p_from: d.from,
          p_rate: Number(d.rate),
          p_divides: d.rate_divides,
        });
        mustAt({ data: true, error }, { rate: "rate", month_closed: "from" });
        return W.rateSaved;
      }),
  );
}

/** The report went to the donor: when is the next one due? */
export async function reportedGrant(_p: FormState, form: FormData): Promise<FormState> {
  const schema = z.object({
    id: uuid(),
    next: z.union([z.literal(""), z.iso.date({ error: words.money.errors.date })]).default(""),
  });
  return runAction(form, { roles: MANAGER, schema, revalidate: ["/"] }, async (d, { supabase }) => {
    await requirePart("grants");
    const { error } = await supabase.rpc("report_handed_in", {
      p_id: d.id,
      ...(d.next ? { p_next: d.next } : {}),
    });
    mustAt({ data: true, error }, {});
    return W.reportedDone;
  });
}

/** Finishing one that has money left, or is owed something, is a decision of the Owner. */
export async function finishGrant(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    { roles: MANAGER, schema: finishSchema, revalidate: ["/"] },
    (d, { supabase }) =>
      besideFields(async () => {
        await requirePart("grants");
        const { error } = await supabase.rpc("finish_grant", {
          p_id: d.id,
          ...(d.rest ? { p_rest: d.rest } : {}),
          ...(d.reason ? { p_reason: d.reason } : {}),
        });
        mustAt({ data: true, error }, { reason: "reason", left: "rest", owed: "rest" });
        return W.finished;
      }),
  );
}

export async function reopenGrant(_p: FormState, form: FormData): Promise<FormState> {
  const schema = z.object({ id: uuid() });
  return runAction(form, { roles: MANAGER, schema, revalidate: ["/"] }, async (d, { supabase }) => {
    await requirePart("grants");
    mustAt({ data: true, error: (await supabase.rpc("reopen_grant", { p_id: d.id })).error }, {});
    return W.reopened;
  });
}

/** Money that was not spent goes back to the donor. Only the Owner. */
export async function giveBack(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    { roles: OWNER_ONLY, schema: backSchema, revalidate: ["/"] },
    (d, { supabase }) =>
      besideFields(async () => {
        await requirePart("grants");
        const { country } = await getBusiness();
        const p = {
          grant: d.grant,
          account: d.account,
          amount: amountIn(
            "amount",
            d.amount,
            await currencyOf(supabase, d.account, "account"),
            country,
          ),
          date: d.date,
          reference: d.reference,
          ...(d.fx_rate ? { rate: Number(d.fx_rate), divides: d.fx_divides } : {}),
        };
        mustAt(await supabase.rpc("give_grant_back", { p_id: d.id, p }), {
          date: "date",
          amount: "amount",
          account: "account",
        });
        return W.backDone;
      }),
  );
}

/** Money with a purpose may be used for something else until a sum: only the Owner, with a reason (FIN-59). */
export async function allowPurpose(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    { roles: OWNER_ONLY, schema: allowSchema, revalidate: ["/"] },
    (d, { supabase }) =>
      besideFields(async () => {
        await requirePart("grants");
        const { main_currency: main, country } = await getBusiness();
        const { error } = await supabase.rpc("allow_purpose", {
          p_id: d.id,
          p_grant_id: d.grant as unknown as string,
          p_minor: amountIn("amount", d.amount, main, country),
          p_reason: d.reason,
        });
        mustAt({ data: true, error }, { amount: "amount", reason: "reason" });
        return W.money.allowed;
      }),
  );
}

export async function endPurposeUse(_p: FormState, form: FormData): Promise<FormState> {
  const schema = z.object({ id: uuid() });
  return runAction(
    form,
    { roles: OWNER_ONLY, schema, revalidate: ["/"] },
    async (d, { supabase }) => {
      const { error } = await supabase.rpc("end_purpose_use", { p_id: d.id });
      mustAt({ data: true, error }, {});
      return W.money.ended;
    },
  );
}
