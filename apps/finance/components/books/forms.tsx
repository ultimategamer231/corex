"use client";

import { useOffline } from "@corex/core/offline/react";
import { parseAmount } from "@corex/core/money-any";
import { Alert } from "@corex/ui/components/alert";
import { Button } from "@corex/ui/components/button";
import { Field } from "@corex/ui/components/field";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import type * as React from "react";
import { useState } from "react";
import { Card } from "@/components/card";
import { Working } from "@/components/spinner";
import { type Device, type NewWork, writeDown } from "@/lib/books/device";
import { numberStyle, type Show } from "@/lib/show";
import { words } from "@/words";

const W = words.device;
type Errors = Record<string, string>;
type Props = { device: Device; currency: string; show: Show; today: string };

/** A form whose work is kept on this device first, with and without internet. */
function WorkForm({
  title,
  action,
  accent,
  read,
  done,
  children,
}: {
  title: string;
  action: string;
  accent?: boolean;
  /** The work, or what is wrong with it. */
  read: (form: FormData, errors: Errors) => NewWork | null;
  done: (number: string | null) => string;
  children: (errors: Errors) => React.ReactNode;
}) {
  const { save } = useOffline();
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  async function submit(form: HTMLFormElement) {
    const found: Errors = {};
    const work = read(new FormData(form), found);
    setErrors(found);
    setMessage(null);
    if (!work || Object.keys(found).length > 0) return;
    setSaving(true);
    try {
      setMessage(done(await writeDown(work, save)));
      form.reset();
    } finally {
      setSaving(false);
    }
  }
  return (
    <Card className="p-4 sm:p-6">
      <h2 className="mb-4 font-display text-[19px] font-bold">{title}</h2>
      <form
        method="post"
        noValidate
        aria-label={title}
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!saving) void submit(event.currentTarget);
        }}
      >
        <div role="status">
          {message ? (
            <Alert tone="success" className="w-full">
              {message}
            </Alert>
          ) : null}
        </div>
        {children(errors)}
        <div>
          <Button type="submit" variant={accent ? "accent" : "primary"} aria-disabled={saving}>
            {saving ? <Working>{W.saving}</Working> : action}
          </Button>
        </div>
      </form>
    </Card>
  );
}

const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
};
function amountIn(form: FormData, name: string, { device, currency }: Props, errors: Errors) {
  try {
    const amount = Number(
      parseAmount(text(form, name), currency, numberStyle(device.lists.country)),
    );
    if (amount > 0) return amount;
  } catch {
    // The same words for every way it can be wrong.
  }
  errors[name] = W.errors.amount;
  return 0;
}
function choice(form: FormData, name: string, errors: Errors) {
  const value = text(form, name);
  if (!value) errors[name] = W.errors.choose;
  return value;
}
function dayOf(form: FormData, today: string, errors: Errors) {
  const day = text(form, "date");
  if (!day || day > today) errors.date = W.errors.date;
  return day;
}
const options = (list: { id: string; name: string }[]) => (
  <>
    <option value="">{W.choose}</option>
    {list.map((o) => (
      <option key={o.id} value={o.id}>
        {o.name}
      </option>
    ))}
  </>
);

export function ExpenseForm(props: Props) {
  const { device, currency, today } = props;
  return (
    <WorkForm
      title={W.expense}
      action={W.save}
      done={() => W.expenseSaved}
      read={(form, errors) => {
        const amount = amountIn(form, "amount", props, errors);
        const data = {
          kind: "out" as const,
          date: dayOf(form, today, errors),
          account: choice(form, "account", errors),
          amount,
          parts: [{ account: choice(form, "category", errors), amount }],
          memo: text(form, "memo") || undefined,
        };
        return { kind: "money", data };
      }}
    >
      {(errors) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="amount" id="expense-amount" label={W.amount} required error={errors.amount}>
            <Input inputMode="decimal" autoComplete="off" />
          </Field>
          <Field name="date" id="expense-date" label={W.date} required error={errors.date}>
            <Input type="date" defaultValue={today} max={today} />
          </Field>
          <Field
            name="account"
            id="expense-account"
            label={W.paidFrom}
            required
            error={errors.account}
          >
            <Select defaultValue="">
              {options(device.lists.money.filter((m) => m.currency === currency))}
            </Select>
          </Field>
          <Field
            name="category"
            id="expense-for"
            label={W.category}
            required
            error={errors.category}
          >
            <Select defaultValue="">{options(device.lists.costs)}</Select>
          </Field>
          <Field name="memo" id="expense-note" label={W.note} className="sm:col-span-2">
            <Input maxLength={500} autoComplete="off" />
          </Field>
        </div>
      )}
    </WorkForm>
  );
}

export function InvoiceForm(props: Props) {
  const { device, currency, today } = props;
  return (
    <WorkForm
      title={W.invoice}
      action={W.send}
      accent
      done={(number) => W.invoiceSaved(number ?? "")}
      read={(form, errors) => {
        const quantity = text(form, "quantity");
        if (!/^\d{1,9}(\.\d{1,4})?$/.test(quantity) || Number(quantity) <= 0)
          errors.quantity = W.errors.quantity;
        const description = text(form, "item");
        if (!description) errors.item = W.errors.text;
        const line = { description, quantity, price: amountIn(form, "price", props, errors) };
        const data = {
          contact: choice(form, "customer", errors),
          currency,
          date: dayOf(form, today, errors),
          lines: [line],
        };
        return { kind: "invoice", data };
      }}
    >
      {(errors) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            name="customer"
            id="invoice-customer"
            label={W.customer}
            required
            error={errors.customer}
          >
            <Select defaultValue="">{options(device.lists.customers)}</Select>
          </Field>
          <Field name="date" id="invoice-date" label={W.date} required error={errors.date}>
            <Input type="date" defaultValue={today} max={today} />
          </Field>
          <Field
            name="item"
            id="invoice-item"
            label={W.item}
            required
            error={errors.item}
            className="sm:col-span-2"
          >
            <Input maxLength={500} autoComplete="off" />
          </Field>
          <Field
            name="quantity"
            id="invoice-quantity"
            label={W.quantity}
            required
            error={errors.quantity}
          >
            <Input inputMode="decimal" autoComplete="off" defaultValue="1" />
          </Field>
          <Field name="price" id="invoice-price" label={W.price} required error={errors.price}>
            <Input inputMode="decimal" autoComplete="off" />
          </Field>
        </div>
      )}
    </WorkForm>
  );
}
