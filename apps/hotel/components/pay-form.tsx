"use client";

import type { Currency } from "@corex/core/money";
import { money } from "@corex/product/format";
import { Panel } from "@corex/ui/components/dashboard";
import { Input } from "@corex/ui/components/input";
import { Banknote, Landmark, ReceiptText, Smartphone } from "lucide-react";
import { useState } from "react";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { Facts, Note } from "@/components/bits";
import { Choice } from "@/components/choice";
import type { FormAction } from "@/components/state-button";
import { Tick } from "@/components/tick";
import {
  balanceWords,
  countsFor,
  CURRENCY_NAMES,
  type Method,
  METHODS,
  rateWords,
  typedMinor,
} from "@/lib/money";

const ICONS = { cash: <Banknote />, mobile_money: <Smartphone />, bank: <Landmark /> };

/** Used by the page of a bill, and by the front desk without internet. */
export function PayForm({
  action,
  offline = false,
  bill,
  leaving,
  guest,
  company = false,
  currency,
  balance,
  coming,
  rate,
}: {
  action: FormAction;
  /** Nobody can look into the account now. */
  offline?: boolean;
  bill: string;
  leaving?: string;
  guest: string;
  /** The guest is a company, and the bill all its invoices. */
  company?: boolean;
  currency: Currency;
  balance: number;
  /** Nights that are not on the bill yet. */
  coming: number;
  rate: number | null;
}) {
  const [id] = useState(() => crypto.randomUUID());
  const [method, setMethod] = useState<Method>("cash");
  const [paid, setPaid] = useState<Currency>(currency);
  const [text, setText] = useState("");
  const minor = typedMinor(text);
  const counts = minor === null ? null : countsFor(minor, paid, currency, rate);
  const after = balance - (counts ?? 0);
  const left = balanceWords(after);
  const due = countsFor(Math.max(balance, 0), currency, paid, rate);
  return (
    <ActionForm
      action={action}
      aria-label="Take a payment"
      resetOnSuccess={false}
      className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] xl:[&>:is([role=alert],[role=status])]:col-span-2"
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="bill" value={bill} />
      {leaving ? <input type="hidden" name="leaving" value={leaving} /> : null}
      <Panel
        id="given"
        title={company ? "What did the company pay?" : "What did the guest give you?"}
      >
        <div className="flex flex-col gap-5">
          <Choice
            name="method"
            label="Paid with"
            value={method}
            onChange={setMethod}
            options={(Object.keys(METHODS) as Method[]).map((m) => ({
              value: m,
              label: METHODS[m],
              icon: ICONS[m],
            }))}
          />
          <Choice
            name="currency"
            label="Currency"
            value={paid}
            onChange={setPaid}
            options={(["USD", "LRD"] as const).map((c) => ({
              value: c,
              label: CURRENCY_NAMES[c],
            }))}
          />
          <FormField
            name="amount"
            label={`Amount in ${CURRENCY_NAMES[paid]}`}
            hint={
              due
                ? company
                  ? `Not paid yet: ${money(due, paid)}`
                  : `The bill is ${money(due, paid)} now`
                : undefined
            }
            required
          >
            <Input
              inputMode="decimal"
              autoComplete="off"
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="text-lg font-bold"
            />
          </FormField>
          {paid === currency ? null : rate ? (
            <div
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-tint px-4 py-3"
              aria-live="polite"
            >
              <span className="text-[15px] text-ink-soft">
                Counts on the bill as, at {rateWords(rate)}
              </span>
              <span className="font-display text-xl font-bold text-primary-dark">
                {counts === null ? "-" : money(counts, currency)}
              </span>
            </div>
          ) : (
            <p className="text-[15px] font-semibold text-warning">
              {offline
                ? "There is no rate of the day on this computer, so take the currency of the bill."
                : "The Manager sets the rate of the day first, on the page Bills."}
            </p>
          )}
          {method === "cash" ? null : (
            <>
              <FormField
                name="reference"
                label={method === "bank" ? "Number of the transfer" : "Number in the money message"}
                hint="Each number works once in the whole hotel"
                required
              >
                <Input autoComplete="off" autoCapitalize="characters" maxLength={60} />
              </FormField>
              {offline ? null : <Tick name="seen" label="I have seen the money in our account" />}
            </>
          )}
          <SubmitButton
            variant="accent"
            className="self-start"
            disabled={!minor || counts === null}
          >
            <ReceiptText aria-hidden="true" />
            Take{minor ? ` ${money(minor, paid)}` : " the payment"}
          </SubmitButton>
        </div>
      </Panel>
      <div className="flex min-w-0 flex-col gap-6">
        <Panel id="bill" title={company ? "Invoices" : `Bill of ${guest}`}>
          <Facts
            rows={[
              [
                balanceWords(balance).label === "Left to pay" ? "Before" : "Paid too much before",
                money(balanceWords(balance).amount, currency),
              ],
              ["This payment", counts === null ? "-" : money(counts, currency)],
              [
                left.label,
                <span key="left" className="font-display text-xl font-bold">
                  {money(left.amount, currency)}
                </span>,
              ],
              ...(coming > 0
                ? ([[company ? "Not invoiced yet" : "Nights to come", money(coming, currency)]] as [
                    string,
                    string,
                  ][])
                : []),
            ]}
          />
        </Panel>
        {method === "cash" ? (
          <Note icon={<Banknote />}>
            Write down what stays in the cash box, without the change you give back.
          </Note>
        ) : (
          <Note icon={<Smartphone />}>
            It counts on the bill when somebody has seen the money in the account.
          </Note>
        )}
      </div>
    </ActionForm>
  );
}
