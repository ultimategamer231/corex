"use client";

import { money } from "@corex/product/format";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { useState } from "react";
import { askRefund } from "@/app/(app)/billing/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { majorText, METHODS, typedMinor } from "@/lib/clinic";

export type RefundLine = { id: string; description: string; left: number; done: boolean };

/** The cashier asks; the Admin decides (CLN-30). Says before asking what the patient gets. */
export function RefundForm({
  lines,
  currency,
  due,
}: {
  lines: RefundLine[];
  currency: string;
  /** Still to pay on the bill; this goes first. */
  due: number;
}) {
  const [chosen, setChosen] = useState("");
  const [amount, setAmount] = useState("");
  const line = lines.find((l) => l.id === chosen);
  const back = Math.max(0, typedMinor(amount, currency) - due);
  return (
    <ActionForm
      action={askRefund}
      aria-label="Ask to give money back"
      onSuccess={() => {
        setChosen("");
        setAmount("");
      }}
    >
      <input type="hidden" name="currency" value={currency} />
      <FormField name="line_id" label="What was not given" required>
        <Select
          value={chosen}
          onChange={(e) => {
            setChosen(e.target.value);
            const next = lines.find((l) => l.id === e.target.value);
            setAmount(next ? majorText(next.left) : "");
          }}
        >
          <option value="">Choose</option>
          {lines.map((l) => (
            <option key={l.id} value={l.id}>
              {l.description}: {money(l.left, currency)}
              {l.done ? ", marked as done" : ""}
            </option>
          ))}
        </Select>
      </FormField>
      {line?.done ? (
        <p className="rounded-lg bg-warning-subtle px-4 py-3 text-sm font-semibold text-warning">
          This is marked as done. The Admin sees that too.
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-3">
        <FormField name="amount" label={`Amount (${currency})`} required>
          <Input
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </FormField>
        <FormField name="method" label="Give back by" required>
          <Select defaultValue="cash">
            {Object.entries(METHODS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </FormField>
      </div>
      <FormField name="reason" label="Reason" required>
        <Textarea rows={2} />
      </FormField>
      <p aria-live="polite" className="text-sm text-ink-soft">
        {line
          ? back > 0
            ? `The patient gets ${money(back, currency)} back.`
            : "Nothing goes back: it comes off what is still to pay."
          : "Money goes back only after the Admin approves."}
      </p>
      <div>
        <SubmitButton variant="secondary" pendingLabel="Asking...">
          Ask the Admin
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
