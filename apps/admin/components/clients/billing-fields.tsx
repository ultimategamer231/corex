"use client";

import { Button } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import { Plus, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { FormField, useFormResult } from "@/components/action-form";
import { BILLING_PERIODS, type Extra, MONTHS_PER_INVOICE } from "@/lib/clients";
import { majorText } from "@/lib/invoices";

type Row = { name: string; quantity: string; price: string };

/** Things billed every period besides the system, such as a branch or SMS. */
export function ExtrasEditor({
  extras = [],
  currency,
  monthly,
}: {
  extras?: Extra[];
  currency: string;
  monthly: boolean;
}) {
  const id = useId();
  const error = useFormResult().fieldErrors?.extras;
  const [rows, setRows] = useState<Row[]>(
    extras.map((e) => ({
      name: e.name,
      quantity: String(e.quantity),
      price: majorText(e.unit_amount_minor),
    })),
  );
  const update = (i: number, change: Partial<Row>) =>
    setRows((all) => all.map((r, j) => (j === i ? { ...r, ...change } : r)));
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 text-sm font-semibold text-ink">
        Extras on the same invoice (optional)
      </legend>
      {error ? (
        <p role="alert" className="text-sm font-semibold text-danger">
          {error}
        </p>
      ) : null}
      {rows.length > 0 ? (
        <ol aria-label="Extras" className="flex flex-col gap-3">
          {rows.map((row, i) => (
            <li
              key={i}
              className="grid grid-cols-[5rem_1fr_auto] items-end gap-3 rounded-xl border border-border p-3 sm:grid-cols-[1fr_5rem_8rem_auto]"
            >
              <div className="col-span-3 flex flex-col gap-1.5 sm:col-span-1">
                <Label htmlFor={`${id}-${i}-n`}>Extra {i + 1}</Label>
                <Input
                  id={`${id}-${i}-n`}
                  name="extraName"
                  placeholder="For example: Extra branch"
                  value={row.name}
                  onChange={(e) => update(i, { name: e.target.value })}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${id}-${i}-q`}>How many</Label>
                <Input
                  id={`${id}-${i}-q`}
                  name="extraQuantity"
                  inputMode="numeric"
                  value={row.quantity}
                  onChange={(e) => update(i, { quantity: e.target.value })}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${id}-${i}-p`}>
                  Each per {monthly ? "month" : "year"} ({currency})
                </Label>
                <Input
                  id={`${id}-${i}-p`}
                  name="extraPrice"
                  inputMode="decimal"
                  value={row.price}
                  onChange={(e) => update(i, { price: e.target.value })}
                />
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setRows((all) => all.filter((_, j) => j !== i))}
              >
                <Trash2 aria-hidden="true" />
                <span className="sr-only">Remove extra {i + 1}</span>
              </Button>
            </li>
          ))}
        </ol>
      ) : null}
      <div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setRows((all) => [...all, { name: "", quantity: "1", price: "" }])}
        >
          <Plus aria-hidden="true" />
          Add extra
        </Button>
      </div>
    </fieldset>
  );
}

/** "Edit subscription": how they pay, the price, extras and the next date. */
export function SubscriptionFields({
  values,
}: {
  values: {
    id: string;
    currency: string;
    period: string;
    amountMinor: number;
    monthsPerInvoice: number;
    extras: Extra[];
    /** Null until the client is live. */
    nextOn: string | null;
  };
}) {
  const [period, setPeriod] = useState(values.period);
  const monthly = period === "month";
  return (
    <>
      <input type="hidden" name="subscriptionId" value={values.id} />
      <input type="hidden" name="currency" value={values.currency} />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField name="period" label="They pay" required>
          <Select value={period} onChange={(e) => setPeriod(e.target.value)}>
            {BILLING_PERIODS.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField
          name="amount"
          label={`Price per ${monthly ? "month" : "year"} (${values.currency})`}
          required
        >
          {/* The other period has another price, so changing it starts empty. */}
          <Input
            key={period}
            inputMode="decimal"
            defaultValue={period === values.period ? majorText(values.amountMinor) : ""}
          />
        </FormField>
        {monthly ? (
          <FormField name="monthsPerInvoice" label="Each invoice covers">
            <Select defaultValue={String(values.monthsPerInvoice)}>
              {MONTHS_PER_INVOICE.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </Select>
          </FormField>
        ) : null}
        {values.nextOn ? (
          <FormField
            name="nextOn"
            label={monthly ? "Next month starts" : "Next renewal"}
            hint="Moves by itself; change it only to correct it or to skip a month"
          >
            <Input type="date" defaultValue={values.nextOn} />
          </FormField>
        ) : null}
      </div>
      <ExtrasEditor extras={values.extras} currency={values.currency} monthly={monthly} />
    </>
  );
}

/** "Add maintenance" for a client who bought the system. */
export function MaintenanceFields({
  contractId,
  currency,
  live,
}: {
  contractId: string;
  currency: string;
  live: boolean;
}) {
  const [period, setPeriod] = useState("year");
  return (
    <>
      <input type="hidden" name="contractId" value={contractId} />
      <input type="hidden" name="currency" value={currency} />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField name="period" label="They pay" required>
          <Select value={period} onChange={(e) => setPeriod(e.target.value)}>
            {BILLING_PERIODS.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField
          name="amount"
          label={`Price per ${period === "month" ? "month" : "year"} (${currency})`}
          required
        >
          <Input inputMode="decimal" />
        </FormField>
        {live ? (
          <FormField
            name="startsOn"
            label="Starts on"
            hint="Leave empty for the day after the free warranty"
          >
            <Input type="date" />
          </FormField>
        ) : null}
      </div>
    </>
  );
}
