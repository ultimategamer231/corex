"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { cn } from "@corex/ui/lib/utils";
import { useMemo, useState } from "react";
import { paySupplier } from "@/app/(app)/bills/actions";
import { receivePayment } from "@/app/(app)/invoices/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { LocalPages, useLocalPages } from "@/components/local-pages";
import {
  AmountField,
  FieldError,
  type MoneyPlace,
  PlaceOptions,
  RateInput,
} from "@/components/money/fields";
import { forInput, minorOf } from "@/lib/amounts";
import { type KeptRule, keptPart } from "@/lib/kept-part";
import { showFor } from "@/lib/show";
import { words } from "@/words";
import { PurposeField } from "@/components/money/purpose-field";
import { MethodField } from "./method-field";

const W = words.selling;
const K = words.kept;
/** Money that comes in from a customer, or goes out to a supplier. */
const SIDES = {
  customer: { action: receivePayment, P: W.pay },
  supplier: { action: paySupplier, P: { ...W.pay, ...words.buying.paying } },
};

export type OpenInvoice = {
  id: string;
  name: string;
  currency: string;
  open: number;
  due: string;
  late: boolean;
  /** Of a bill: the whole amount and the sales tax in it, for the tax that is kept back. */
  total?: number;
  tax?: number;
};

/** One payment for several invoices or bills, the oldest first, and the rest as credit (FIN-20). */
export function PayForm({
  side = "customer",
  id,
  customer,
  invoices,
  first,
  place: firstPlace,
  places,
  main,
  country,
  today,
  kept = [],
  usualTax = "",
}: {
  side?: keyof typeof SIDES;
  id: string;
  /** Or the supplier. */
  customer: string;
  invoices: OpenInvoice[];
  /** The invoice somebody came from. */
  first?: string;
  place: string;
  places: MoneyPlace[];
  main: string;
  country: string;
  today: string;
  /** The taxes that can be kept back from a supplier, and the usual one (FIN-99). */
  kept?: KeptRule[];
  usualTax?: string;
}) {
  const { action, P } = SIDES[side];
  const show = useMemo(() => showFor(country), [country]);
  const start = invoices.find((i) => i.id === first);
  const [place, setPlace] = useState(firstPlace);
  const currency = places.find((p) => p.id === place)?.currency ?? main;
  const [amount, setAmount] = useState(
    start?.currency === currency ? forInput(start.open, currency, country) : "",
  );
  // What somebody typed for the invoices; nothing yet means the oldest first.
  const [typed, setTyped] = useState<Record<string, string> | null>(null);
  const [other, setOther] = useState(start && start.currency !== currency ? start.id : "");

  const mine = invoices
    .filter((i) => i.currency === currency)
    .sort((a, b) => Number(b.id === first) - Number(a.id === first));
  const others = invoices.filter((i) => i.currency !== currency);
  const single = others.find((i) => i.id === other);
  const [settles, setSettles] = useState(
    single ? forInput(single.open, single.currency, country) : "",
  );
  const came = minorOf(amount, currency, country) ?? 0;
  const parts = typed ?? oldestFirst(mine, came, (m) => forInput(m, currency, country));
  const given = mine.reduce(
    (sum, i) => sum + (minorOf(parts[i.id] ?? "", currency, country) ?? 0),
    0,
  );
  const rest = came - given;
  const uses = single
    ? [{ invoice: single.id, amount: settles }]
    : mine
        .map((i) => ({ invoice: i.id, amount: parts[i.id] ?? "" }))
        .filter((u) => u.amount.trim());
  const [taxId, setTaxId] = useState(usualTax);
  const rule = invoices.length > 0 ? kept.find((k) => k.id === taxId) : undefined;
  const back = uses.reduce((sum, u) => {
    const bill = invoices.find((i) => i.id === u.invoice);
    const minor = bill ? minorOf(u.amount, bill.currency, country) : null;
    if (!rule || !bill || !minor) return sum;
    return sum + keptPart(rule, { total: bill.total ?? 0, tax: bill.tax ?? 0 }, minor).tax;
  }, 0);
  const at = useLocalPages(mine.length);
  const { first: from, ...pages } = at;

  return (
    <ActionForm
      action={action}
      work={side === "customer" ? "payment" : undefined}
      resetOnSuccess={false}
      aria-label={P.title}
      className="max-w-4xl"
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="customer" value={customer} />
      <input type="hidden" name="uses" value={JSON.stringify(uses)} />
      {single ? <input type="hidden" name="other" value={single.currency} /> : null}
      <div className={`${CARD} grid gap-x-4 gap-y-5 p-4 sm:grid-cols-2 sm:p-6`}>
        <div className="sm:col-span-2">
          <AmountField
            label={rule && !single ? K.wholeAmount : P.amount}
            currency={currency}
            value={amount}
            onChange={setAmount}
          />
        </div>
        {kept.length > 0 && invoices.length > 0 ? (
          <div className="sm:col-span-2">
            <FormField name="tax" label={K.choose} hint={K.chooseHint}>
              <Select value={taxId} onChange={(e) => setTaxId(e.target.value)}>
                <option value="">{K.chooseNone}</option>
                {kept.map((k) => (
                  <option key={k.id} value={k.id}>
                    {K.usualIs(k.name, show.figure(k.percent))}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
        ) : null}
        <FormField name="account_id" label={P.account} required>
          <Select
            value={place}
            onChange={(e) => {
              const next = places.find((p) => p.id === e.target.value)?.currency ?? main;
              setPlace(e.target.value);
              // Another currency: other invoices, other amounts.
              if (next !== currency) {
                setTyped(null);
                setOther(start && start.currency !== next ? start.id : "");
                if (start && start.currency !== next)
                  setSettles(forInput(start.open, start.currency, country));
              }
            }}
          >
            <PlaceOptions places={places} />
          </Select>
        </FormField>
        <MethodField label={P.method} place={place} places={places} />
        <FormField name="date" label={P.date} required>
          <Input type="date" defaultValue={today} max={today} />
        </FormField>
        <FormField name="reference" label={P.reference} hint={P.referenceHint}>
          <Input maxLength={120} autoComplete="off" />
        </FormField>
        <RateInput key={currency} main={main} currency={currency} />
      </div>

      <section aria-labelledby="for-what" className={cn(CARD, "mt-1 overflow-hidden")}>
        <div className="px-4 pt-4 pb-3 sm:px-6">
          <h2 id="for-what" className="font-display text-[19px] font-bold">
            {P.forWhat}
          </h2>
          <p className="text-sm text-muted">
            {single
              ? P.settlesHint
              : mine.length > 0
                ? mine[0]?.id === first
                  ? P.thisFirst
                  : P.oldest
                : others.length > 0
                  ? P.noneIn(currency)
                  : P.noOpen}
          </p>
        </div>
        {others.length > 0 ? (
          <div className="grid gap-4 px-4 pb-4 sm:grid-cols-2 sm:px-6">
            <FormField name="which" label={P.which}>
              <Select
                value={other}
                onChange={(e) => {
                  const next = others.find((i) => i.id === e.target.value);
                  setOther(e.target.value);
                  if (next) setSettles(forInput(next.open, next.currency, country));
                }}
              >
                <option value="">{P.inCurrency(currency)}</option>
                {others.map((i) => (
                  <option key={i.id} value={i.id}>
                    {`${i.name}, ${P.openOf(show.money(i.open, i.currency))}`}
                  </option>
                ))}
              </Select>
            </FormField>
            {single ? (
              <FormField name="uses" label={P.settles(single.currency)} required>
                <Input
                  // Sent in "uses" with the other parts.
                  name=""
                  inputMode="decimal"
                  autoComplete="off"
                  value={settles}
                  onChange={(e) => setSettles(e.target.value)}
                  className="text-right tabular-nums"
                />
              </FormField>
            ) : null}
          </div>
        ) : null}
        {!single && mine.length > 0 ? (
          <>
            <ul className="divide-y divide-border border-y border-border">
              {mine.slice(from, from + 10).map((i) => (
                <li
                  key={i.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-6"
                >
                  <p className="min-w-0">
                    <span className="font-semibold">{i.name}</span>
                    <span className="block text-sm text-muted">
                      {[
                        P.openOf(show.money(i.open, i.currency)),
                        i.due && W.dueOn(show.day(i.due)),
                        i.late && P.late,
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </span>
                  </p>
                  <Input
                    aria-label={P.forInvoice(i.name)}
                    inputMode="decimal"
                    autoComplete="off"
                    maxLength={30}
                    value={parts[i.id] ?? ""}
                    onChange={(e) => setTyped({ ...parts, [i.id]: e.target.value })}
                    className="w-40 text-right tabular-nums"
                  />
                </li>
              ))}
            </ul>
            <div className="flex justify-end px-4 py-1 sm:px-6">
              <LocalPages label={P.forWhat} {...pages} />
            </div>
          </>
        ) : null}
        <div className="px-4 py-4 sm:px-6">
          {rule && back > 0 ? (
            <div role="status">
              <dl className="mb-3 grid max-w-md grid-cols-[1fr_auto] gap-x-6 gap-y-1">
                <dt>{K.back(rule.name)}</dt>
                <dd className="text-right tabular-nums">
                  {show.money(back, single?.currency ?? currency)}
                </dd>
                {single ? null : (
                  <>
                    <dt className="font-semibold">{K.toSupplier}</dt>
                    <dd className="text-right font-semibold tabular-nums">
                      {show.money(Math.max(came - back, 0), currency)}
                    </dd>
                  </>
                )}
              </dl>
            </div>
          ) : null}
          {single ? null : rest < 0 ? (
            <p role="status" className="mb-3 font-medium text-danger">
              {P.short(show.money(-rest, currency))}
            </p>
          ) : rest > 0 ? (
            rule ? (
              <p role="status" className="mb-3 font-medium text-danger">
                {K.wholeBills}
              </p>
            ) : mine.length > 0 ? (
              <label className="mb-3 flex min-h-11 items-center gap-3">
                <input type="checkbox" name="keep" value="yes" className="size-5 accent-primary" />
                {P.keep(show.money(rest, currency))}
              </label>
            ) : (
              <input type="hidden" name="keep" value="yes" />
            )
          ) : null}
          <FieldError name="keep" />
          {single ? null : <FieldError name="uses" />}
          <PurposeField />
          <SubmitButton variant="accent" size="lg" className="mt-1 max-sm:w-full">
            {P.save}
          </SubmitButton>
        </div>
      </section>
    </ActionForm>
  );
}

/** Fills the invoices one after the other, in the order they are given. */
export function oldestFirst(
  invoices: readonly OpenInvoice[],
  came: number,
  write: (minor: number) => string,
): Record<string, string> {
  let left = came;
  const parts: Record<string, string> = {};
  for (const i of invoices) {
    const part = Math.min(left, i.open);
    if (part <= 0) break;
    parts[i.id] = write(part);
    left -= part;
  }
  return parts;
}
