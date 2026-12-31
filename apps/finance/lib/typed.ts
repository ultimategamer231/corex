// What a form says, as amounts for the database. The same on the server and on a device that
// works without internet (lib/books), so nothing here may need the server.
import { ActionError } from "@corex/product/errors";
import type { FormState } from "@corex/product/form-state";
import { words } from "@/words";
import { minorOf, priceOf } from "./amounts";
import type { Entry } from "./schemas";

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

/** The amount of an entry and its parts, each with the tax inside it. */
export function entryAmounts(d: Entry, currency: string, country: string) {
  const amount = amountIn("amount", d.amount, currency, country);
  const taxIn = (p: Pick<Entry, "tax" | "tax_amount">, whole: number, field: string) => {
    if (!p.tax) return {};
    if (!p.tax_amount || d.type === "income") return { tax: p.tax };
    const written = priceOf(p.tax_amount, currency, country);
    if (written === null || written > whole) throw new FieldError(field, E.taxAmount);
    return { tax: p.tax, tax_amount: written };
  };
  const label = (p: Pick<Entry, "project" | "branch">) => ({
    ...(p.project ? { project: p.project } : {}),
    ...(p.branch ? { branch: p.branch } : {}),
  });
  const parts = d.parts?.map((p) => {
    const whole = amountIn("parts", p.amount, currency, country);
    return { account: p.account, amount: whole, ...taxIn(p, whole, "part_tax"), ...label(p) };
  }) ?? [{ account: d.category_id ?? "", amount, ...taxIn(d, amount, "tax_amount"), ...label(d) }];
  if (parts.reduce((sum, p) => sum + p.amount, 0) !== amount)
    throw new FieldError("parts", E.parts);
  return { amount, parts };
}

/** What a payment settles, and whether the rest may stay as credit (FIN-20). */
export function paymentAmounts(
  d: { amount: string; other?: string; keep?: string; uses: { invoice: string; amount: string }[] },
  currency: string,
  country: string,
) {
  const amount = amountIn("amount", d.amount, currency, country);
  const uses = d.uses
    .filter((u) => u.amount.trim())
    .map((u) => ({
      invoice: u.invoice,
      amount: amountIn("uses", u.amount, d.other || currency, country),
    }));
  if (!d.other) {
    const rest = amount - uses.reduce((sum, u) => sum + u.amount, 0);
    if (rest < 0) throw new FieldError("uses", words.selling.errors.over);
    if (rest > 0 && !d.keep) throw new FieldError("keep", words.selling.errors.keep);
  }
  return { amount, uses };
}
