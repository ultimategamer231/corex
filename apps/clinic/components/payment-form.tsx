"use client";

import { money } from "@corex/product/format";
import { Button } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Plus, ReceiptText, X } from "lucide-react";
import { useState } from "react";
import { takePayment } from "@/app/(app)/billing/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { majorText, MAX_WAYS, METHODS, typedMinor } from "@/lib/clinic";

type Way = { key: number; method: keyof typeof METHODS; amount: string };

/** One payment, in cash and mobile money together if need be, with one receipt (CLN-33). */
export function PaymentForm({
  invoiceId,
  paymentId,
  currency,
  due,
}: {
  invoiceId: string;
  paymentId: string;
  currency: string;
  due: number;
}) {
  const [ways, setWays] = useState<Way[]>([{ key: 0, method: "cash", amount: majorText(due) }]);
  const received = ways.reduce((sum, w) => sum + typedMinor(w.amount, currency), 0);
  const left = due - received;
  const change = (key: number, to: Partial<Way>) =>
    setWays((all) => all.map((w) => (w.key === key ? { ...w, ...to } : w)));
  return (
    <ActionForm action={takePayment} resetOnSuccess={false} aria-label="Record a payment">
      <input type="hidden" name="payment_id" value={paymentId} />
      <input type="hidden" name="invoice_id" value={invoiceId} />
      <input type="hidden" name="currency" value={currency} />
      {ways.map((w, i) => (
        <fieldset
          key={w.key}
          className="flex flex-col gap-3 border-t border-border pt-3 first-of-type:border-0 first-of-type:pt-0"
        >
          <legend className="sr-only">Way of paying {i + 1}</legend>
          <div className="grid grid-cols-2 gap-3">
            <FormField name={`method_${i}`} label="Paid by" required>
              <Select
                value={w.method}
                onChange={(e) => change(w.key, { method: e.target.value as Way["method"] })}
              >
                {Object.entries(METHODS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField name={`amount_${i}`} label={`Amount (${currency})`} required>
              <Input
                inputMode="decimal"
                autoComplete="off"
                value={w.amount}
                onChange={(e) => change(w.key, { amount: e.target.value })}
              />
            </FormField>
          </div>
          {w.method === "cash" ? null : (
            <FormField
              name={`reference_${i}`}
              label={w.method === "mobile_money" ? "Mobile money reference" : "Reference"}
            >
              <Input autoComplete="off" />
            </FormField>
          )}
          {ways.length > 1 ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="self-start"
              onClick={() => setWays((all) => all.filter((x) => x.key !== w.key))}
            >
              <X aria-hidden="true" />
              Remove {METHODS[w.method].toLowerCase()}
            </Button>
          ) : null}
        </fieldset>
      ))}
      {ways.length < MAX_WAYS ? (
        <Button
          type="button"
          variant="secondary"
          onClick={() =>
            setWays((all) => [
              ...all,
              {
                key: Math.max(...all.map((w) => w.key)) + 1,
                method: all.some((w) => w.method === "mobile_money") ? "bank" : "mobile_money",
                amount: left > 0 ? majorText(left) : "",
              },
            ])
          }
        >
          <Plus aria-hidden="true" />
          Add another way to pay
        </Button>
      ) : null}
      <dl aria-live="polite" className="flex flex-col divide-y divide-border">
        <div className="flex justify-between gap-3 py-2.5">
          <dt className="text-ink-soft">Received</dt>
          <dd className="font-bold tabular-nums">{money(received, currency)}</dd>
        </div>
        <div className="flex justify-between gap-3 py-2.5">
          <dt className="text-ink-soft">{left < 0 ? "Too much" : "Still to pay"}</dt>
          <dd
            className={left < 0 ? "font-bold text-danger tabular-nums" : "font-bold tabular-nums"}
          >
            {money(Math.abs(left), currency)}
          </dd>
        </div>
      </dl>
      <SubmitButton variant="accent" pendingLabel="Recording..." className="w-full">
        <ReceiptText aria-hidden="true" />
        Take the payment
      </SubmitButton>
      {ways.length > 1 ? (
        <p className="text-sm text-muted">One receipt shows every way of paying.</p>
      ) : null}
    </ActionForm>
  );
}
