"use server";

import type { FormState } from "@corex/product/form-state";
import { rows } from "@corex/product/queries";
import { z } from "zod";
import { ActionError, must, runAction, uuid } from "@/lib/action";
import { getBusiness } from "@/lib/business";
import { amountIn, currencyOf, FieldError, fieldState } from "@/lib/entries";
import { requirePart } from "@/lib/parts";
import { passwordKey } from "@/lib/password";
import { payCompanies, paySeal, PayTrouble, tellCompany } from "@/lib/pay/company";
import { payColumn, SEPARATORS } from "@/lib/pay/format";
import { seal } from "@/lib/bank/seal";
import { rateDivides, rateArgs, rateText } from "@/lib/rates";
import { MANAGER, OWNER, type Role } from "@/lib/roles";
import { jsonField } from "@/lib/sale-schema";
import { saveAndOpen } from "@/lib/save-and-open";
import { type FinanceDb, getAdminSupabase } from "@/lib/supabase";
import { words } from "@/words";

const W = words.paying;
const E = W.errors;
const D = W.details;

const options = <T>(schema: z.ZodType<T>, roles: readonly Role[] = MANAGER) => ({
  roles,
  schema,
  revalidate: ["/"],
});
/** What is wrong with one field is said beside it. */
async function beside(work: () => Promise<string>): Promise<string | FormState> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof FieldError) return fieldState(error);
    throw error;
  }
}
const done = (error: Parameters<typeof must>[0]["error"]) => must({ data: true, error });
const text = (error: string, longest: number) =>
  z.string({ error }).trim().min(1, error).max(longest, error);
const why = text(E.why, 300);

// Where the money goes (FIN-49) -----------------------------------------------------------------------------

const payeeSchema = z.object({
  id: uuid(),
  contact: z.uuid().optional(),
  employee: z.uuid().optional(),
  kind: z.enum(["bank", "mobile_money"], { error: E.kind }),
  company: text(E.company, 80),
  branch: z.string().trim().max(60).optional(),
  holder: text(E.holder, 120),
  number: z
    .string({ error: E.number })
    .trim()
    .regex(/^[+0-9A-Za-z][0-9A-Za-z ./-]{2,59}$/, E.number),
});
export async function savePayee(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(form, options(payeeSchema), async ({ id, ...p }, { supabase }) => {
    await requirePart("paying");
    must(await supabase.rpc("add_payee_detail", { p_id: id, p }));
    return D.added;
  });
}
const one = z.object({ id: uuid() });
export async function confirmPayee(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(form, options(one), async ({ id }, { supabase }) => {
    done((await supabase.rpc("confirm_payee_detail", { p_id: id })).error);
    return D.confirmed;
  });
}
export async function removePayee(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(form, options(one), async ({ id }, { supabase }) => {
    done((await supabase.rpc("remove_payee_detail", { p_id: id })).error);
    return D.removed;
  });
}

// Payment runs ----------------------------------------------------------------------------------------------

const runSchema = z.object({
  id: uuid(),
  revision: z.coerce.number().int().positive().optional(),
  account: uuid(),
  day: z.iso.date({ error: words.money.errors.date }),
  note: z.string().trim().max(300).optional(),
  category: z.uuid().or(z.literal("")).optional(),
  uses: jsonField(
    z
      .array(
        z.union([
          z.object({ bill: z.uuid(), amount: z.string().max(40), tax: z.uuid().optional() }),
          z.object({ payslip: z.uuid() }),
        ]),
      )
      .min(1)
      .max(500),
    E.nothing,
  ),
});
export async function saveRun(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    runSchema,
    async (d, { supabase, country }) => {
      await requirePart("paying");
      const currency = await currencyOf(supabase, d.account, "account");
      const uses = d.uses.map((u) =>
        "bill" in u
          ? { ...u, amount: amountIn("uses", u.amount, currency, country) }
          : { payslip: u.payslip },
      );
      // The form asks for a category only for a payroll that is not in the books yet.
      if (d.category === "") throw new FieldError("category", W.chooseCategory);
      const id = must(
        await supabase.rpc("prepare_payment_run", {
          p_id: d.id,
          p: {
            account: d.account,
            day: d.day,
            note: d.note ?? null,
            ...(d.category ? { category: d.category } : {}),
            uses,
          },
          ...(d.revision ? { p_revision: d.revision } : {}),
        }),
      );
      return `/paying/${id}`;
    },
    MANAGER,
  );
}

/** FIN-47: exactly the version that was on the screen, with the password once more. */
export async function approveRun(_p: FormState, form: FormData): Promise<FormState> {
  const schema = one.extend({
    revision: z.coerce.number().int().positive(),
    password: z.string().max(200).default(""),
  });
  return runAction(form, options(schema), (d, { supabase, member }) =>
    beside(async () => {
      const key = await passwordKey(
        supabase,
        { id: member.userId, password: d.password },
        "approve_run",
        `${d.id}:${d.revision}`,
      );
      const { error } = await supabase.rpc("approve_payment_run", {
        p_id: d.id,
        p_revision: d.revision,
        p_key: key,
      });
      done(error);
      return W.approved;
    }),
  );
}
const withReason = one.extend({ why });
export async function returnRun(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(form, options(withReason), async (d, { supabase }) => {
    done((await supabase.rpc("return_payment_run", { p_id: d.id, p_reason: d.why })).error);
    return W.sentBack;
  });
}
export async function stopRun(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(form, options(withReason), async (d, { supabase }) => {
    done((await supabase.rpc("stop_payment_run", { p_id: d.id, p_reason: d.why })).error);
    return W.stopped;
  });
}

// What happened at the bank (FIN-50) ----------------------------------------------------------------------

type Mark = { id: string; paid: boolean; amount?: number; reference?: string; reason?: string };
const paidSchema = z.object({
  run: uuid(),
  /** Without it: everything that is not marked yet. */
  item: z.uuid().optional(),
  date: z.iso.date({ error: words.money.errors.date }),
  amount: z.string().trim().max(40).optional(),
  reference: z.string().trim().max(80, E.reference).optional(),
  fx_rate: rateText,
  fx_divides: rateDivides,
});
async function runOf(db: FinanceDb, id: string) {
  const run = await db
    .from("payment_runs")
    .select("id, account_id, currency, accounts(type)")
    .eq("id", id)
    .maybeSingle()
    .then(rows);
  if (!run) throw new ActionError(E.changed);
  return run;
}
export async function markPaid(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(form, options(paidSchema), (d, { supabase }) =>
    beside(async () => {
      const [run, { country }] = await Promise.all([runOf(supabase, d.run), getBusiness()]);
      if (!d.reference && run.accounts.type !== "cash")
        throw new FieldError("reference", E.reference);
      const ids = d.item
        ? [d.item]
        : (
            await supabase
              .from("payment_run_items")
              .select("id")
              .eq("run_id", d.run)
              .eq("state", "open")
              .limit(1000)
              .then(rows)
          ).map((i) => i.id);
      if (ids.length === 0) throw new ActionError(E.changed);
      const amount =
        d.item && d.amount ? amountIn("amount", d.amount, run.currency, country) : undefined;
      const items: Mark[] = ids.map((id) => ({ id, paid: true, amount, reference: d.reference }));
      const { error } = await supabase.rpc("settle_payment_run", {
        p_id: d.run,
        p_items: items,
        p_date: d.date,
        ...rateArgs(d),
      });
      if (error?.details === "more_than_run") throw new FieldError("amount", E.tooMuch);
      done(error);
      return W.booked;
    }),
  );
}
export async function markFailed(_p: FormState, form: FormData): Promise<FormState> {
  const schema = z.object({
    run: uuid(),
    item: uuid(),
    date: z.iso.date({ error: words.money.errors.date }),
    why,
  });
  return runAction(form, options(schema), async (d, { supabase }) => {
    const items: Mark[] = [{ id: d.item, paid: false, reason: d.why }];
    done(
      (await supabase.rpc("settle_payment_run", { p_id: d.run, p_items: items, p_date: d.date }))
        .error,
    );
    return W.isOpen;
  });
}

// The payment company ----------------------------------------------------------------------------------------

/** Sends an approved run, or asks again how it stands; what the company answered is booked at once. */
export async function sendRun(_p: FormState, form: FormData): Promise<FormState> {
  const schema = one.extend({
    date: z.iso.date(),
    fx_rate: rateText,
    fx_divides: rateDivides,
  });
  return runAction(form, options(schema), async (d, { supabase }) => {
    const run = await runOf(supabase, d.id);
    let answers;
    try {
      answers = await tellCompany(supabase, getAdminSupabase(), run);
    } catch (error) {
      if (error instanceof PayTrouble) throw new ActionError(E.connection);
      throw error;
    }
    const known = answers.filter((a) => a.state !== "sent");
    if (known.length > 0) {
      const items: Mark[] = known.map((a) => ({
        id: a.id,
        paid: a.state === "paid",
        reference: a.reference ?? a.id.slice(0, 8),
        reason: a.reason ?? W.markFailed,
      }));
      done(
        (
          await supabase.rpc("settle_payment_run", {
            p_id: d.id,
            p_items: items,
            p_date: d.date,
            ...rateArgs(d),
          })
        ).error,
      );
    }
    const paid = known.filter((a) => a.state === "paid").length;
    return known.length === 0
      ? W.sent
      : W.answered(paid, known.length - paid, answers.length - known.length);
  });
}
export async function connectCompany(_p: FormState, form: FormData): Promise<FormState> {
  const schema = z.object({
    account: uuid(),
    company: z.string(),
    key: z.string().trim().min(8).max(500),
  });
  return runAction(
    form,
    { ...options(schema, OWNER), demoBlocked: true },
    async (d, { member }) => {
      const company = payCompanies().find((c) => c.id === d.company);
      if (!company) throw new ActionError(E.connection);
      must(
        await getAdminSupabase().rpc("save_payment_connection", {
          p_account_id: d.account,
          p_company: company.id,
          p_cipher: seal(d.key, paySeal(d.account)),
          p_actor: member.userId,
        }),
      );
      return W.setup.saved;
    },
  );
}
export async function disconnectCompany(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(form, options(z.object({ account: uuid() }), OWNER), async (d, { supabase }) => {
    done((await supabase.rpc("end_payment_connection", { p_account_id: d.account })).error);
    return W.setup.saved;
  });
}

// Settings ----------------------------------------------------------------------------------------------------

export async function setAccountantApproves(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    options(z.object({ on: z.enum(["yes", "no"]) }), ["owner"]),
    async ({ on }, { supabase }) => {
      done((await supabase.rpc("set_accountant_approves", { p_on: on === "yes" })).error);
      return W.setup.saved;
    },
  );
}
export async function saveFormat(_p: FormState, form: FormData): Promise<FormState> {
  const schema = z.object({
    account: uuid(),
    kind: z.enum(["xlsx", "csv"]),
    separator: z.enum(SEPARATORS).default(","),
    titles: z.literal("yes").optional(),
    columns: jsonField(z.array(payColumn).min(1).max(30), E.columns),
  });
  return runAction(form, options(schema), (d, { supabase }) =>
    beside(async () => {
      const has = (field: string) => d.columns.some((c) => c.field === field);
      if (!has("number") || !has("amount")) throw new FieldError("columns", E.columns);
      const { error } = await supabase.rpc("save_payment_format", {
        p_account_id: d.account,
        p: {
          kind: d.kind,
          separator: d.separator,
          with_titles: d.kind === "xlsx" || d.titles === "yes",
          columns: d.columns,
        },
      });
      done(error);
      return W.setup.saved;
    }),
  );
}
