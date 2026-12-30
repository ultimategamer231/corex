// Saves money entries, from the forms and from the offline outbox alike (SPEC.md 10): all
// come with the id made when the form was opened, so a second try saves nothing new.
import { createHash } from "node:crypto";
import { rows } from "@corex/product/queries";
import type { FormState } from "@corex/product/form-state";
import type { Json } from "@corex/db/types/finance";
import { words } from "@/words";
import { ActionError } from "./action";
import { minorOf, priceOf } from "./amounts";
import { rateArgs } from "./rates";
import type { Entry, Move } from "./schemas";
import type { FinanceDb } from "./supabase";

const E = words.money.errors;

/** Something in the form is wrong: which field, and what to do. */
export class FieldError extends ActionError {
  constructor(
    readonly field: string,
    message: string,
  ) {
    super(message);
  }
}
export const fieldState = (error: FieldError): FormState => ({
  status: "error",
  message: "",
  fieldErrors: { [error.field]: error.message },
});

export function amountIn(field: string, typed: string, currency: string, country: string) {
  const minor = minorOf(typed, currency, country);
  if (minor === null) throw new FieldError(field, E.amount);
  return minor;
}

export async function currencyOf(db: FinanceDb, id: string, field = "account_id") {
  const { data } = await db.from("accounts").select("currency").eq("id", id).maybeSingle();
  if (!data) throw new FieldError(field, E.account);
  return data.currency;
}

/** Always the same id for the same text, so what is sent twice is there once. */
function idFrom(text: string): string {
  const h = createHash("sha256").update(text).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Somebody who was typed in the form gets into the list, unless that name is there already. */
export async function contactOf(
  db: FinanceDb,
  d: Pick<Entry, "id" | "counterparty_id" | "contact_name" | "type">,
): Promise<string | undefined> {
  if (d.counterparty_id !== "new") return d.counterparty_id || undefined;
  const name = d.contact_name;
  if (!name) throw new FieldError("contact_name", E.name);
  const [known] = rows(
    await db
      .from("counterparties")
      .select("id")
      .ilike("name", name.replace(/[\\%_]/g, "\\$&"))
      .order("active", { ascending: false })
      .order("created_at")
      .limit(1),
  );
  if (known) return known.id;
  const id = idFrom(`${d.id} ${name.toLowerCase()}`);
  const { error } = await db
    .from("counterparties")
    .insert({ id, name, type: d.type === "income" ? "customer" : "vendor" });
  if (error && error.code !== "23505") throw new FieldError("contact_name", E.name);
  return id;
}

type Correction = { oldId: string; reason: string; kept: string[] };

export async function saveEntry(
  db: FinanceDb,
  d: Entry,
  {
    country,
    files,
    corrects,
  }: {
    country: string;
    /** Stores the photos, once everything else is right. */ files: () => Promise<string[]>;
    corrects?: Correction;
  },
) {
  const currency = await currencyOf(db, d.account_id);
  const amount = amountIn("amount", d.amount, currency, country);
  /** The tax inside a part, for the database. */
  const taxIn = (p: Pick<Entry, "tax" | "tax_amount">, whole: number, field: string) => {
    if (!p.tax) return {};
    if (!p.tax_amount || d.type === "income") return { tax: p.tax };
    const written = priceOf(p.tax_amount, currency, country);
    if (written === null || written > whole) throw new FieldError(field, E.taxAmount);
    return { tax: p.tax, tax_amount: written };
  };
  const parts = d.parts?.map((p) => {
    const whole = amountIn("parts", p.amount, currency, country);
    return { account: p.account, amount: whole, ...taxIn(p, whole, "part_tax") };
  }) ?? [{ account: d.category_id ?? "", amount, ...taxIn(d, amount, "tax_amount") }];
  if (parts.reduce((sum, p) => sum + p.amount, 0) !== amount)
    throw new FieldError("parts", E.parts);
  const kind = d.type === "income" ? "in" : "out";
  const contact = await contactOf(db, d);
  const fileIds = await files();
  if (corrects)
    return db.rpc("correct_money", {
      p_old_id: corrects.oldId,
      p_reason: corrects.reason,
      p_new: {
        id: d.id,
        kind,
        date: d.date,
        account: d.account_id,
        amount,
        parts,
        contact: contact ?? null,
        memo: d.memo,
        reference: d.reference,
        rate: d.fx_rate,
        divides: d.fx_divides,
        files: [...corrects.kept, ...fileIds],
      } satisfies Json,
    });
  return db.rpc("record_money", {
    p_id: d.id,
    p_kind: kind,
    p_date: d.date,
    p_account_id: d.account_id,
    p_amount_minor: amount,
    p_parts: parts,
    p_contact_id: contact,
    p_memo: d.memo ?? undefined,
    p_reference: d.reference ?? undefined,
    p_file_ids: fileIds.length > 0 ? fileIds : undefined,
    ...rateArgs(d),
  });
}

export async function saveMove(
  db: FinanceDb,
  d: Move,
  { country, corrects }: { country: string; corrects?: Omit<Correction, "kept"> },
) {
  if (d.account_id === d.to_account_id) throw new FieldError("to_account_id", E.other);
  const [currency, toCurrency] = await Promise.all([
    currencyOf(db, d.account_id),
    currencyOf(db, d.to_account_id, "to_account_id"),
  ]);
  const amount = amountIn("amount", d.amount, currency, country);
  const other = currency !== toCurrency;
  if (other && !d.to_amount) throw new FieldError("to_amount", E.arrived);
  const arrived = other ? amountIn("to_amount", d.to_amount ?? "", toCurrency, country) : undefined;
  const fee = d.fee ? amountIn("fee", d.fee, currency, country) : undefined;
  if (corrects)
    return db.rpc("correct_money", {
      p_old_id: corrects.oldId,
      p_reason: corrects.reason,
      p_new: {
        id: d.id,
        kind: "transfer",
        date: d.date,
        account: d.account_id,
        to_account: d.to_account_id,
        amount,
        to_amount: arrived ?? null,
        fee: fee ?? null,
        memo: d.memo,
        rate: d.fx_rate,
        divides: d.fx_divides,
      } satisfies Json,
    });
  return db.rpc("move_money", {
    p_id: d.id,
    p_date: d.date,
    p_account_id: d.account_id,
    p_to_account_id: d.to_account_id,
    p_amount_minor: amount,
    p_to_amount_minor: arrived,
    p_fee_minor: fee,
    p_memo: d.memo ?? undefined,
    ...rateArgs(d),
  });
}
