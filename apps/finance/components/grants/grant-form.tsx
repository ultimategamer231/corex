"use client";

import { Button } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { cn } from "@corex/ui/lib/utils";
import { Plus, X } from "lucide-react";
import { useMemo, useState } from "react";
import { saveGrant } from "@/app/(app)/grants/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { FieldError, PersonField } from "@/components/money/fields";
import { options, withCurrency } from "@/components/money/options";
import { RateField } from "@/components/money/rate-field";
import { minorOf, priceOf } from "@/lib/amounts";
import type { grantForm } from "@/lib/grants";
import { COUNTS, KINDS } from "@/lib/grant-schema";
import { rateQuestion } from "@/lib/rates";
import { showFor } from "@/lib/show";
import { words } from "@/words";
import { Picker } from "./picker";

const W = words.grants;
type Props = Awaited<ReturnType<typeof grantForm>> & { id: string };
type Line = { key: number; name: string; amount: string; accounts: string[] };
const WIDE = "sm:col-span-2";

/** A grant with the budget of its donor, or a gift for one purpose (F21). */
export function GrantForm({
  id,
  start,
  seen,
  booked,
  donors,
  accounts,
  costs,
  income,
  projects,
  currencies,
  main,
  country,
  today,
}: Props) {
  const show = useMemo(() => showFor(country), [country]);
  const [kind, setKind] = useState(start.kind);
  const [donor, setDonor] = useState(start.donor);
  const [currency, setCurrency] = useState(start.currency);
  const [amount, setAmount] = useState(start.amount);
  const [chosen, setChosen] = useState<string[]>(start.projects);
  const [lines, setLines] = useState<Line[]>(() =>
    start.lines.length > 0
      ? start.lines.map((l, key) => ({ ...l, key }))
      : [{ key: 0, name: "", amount: "", accounts: [] }],
  );
  const gift = kind === "gift";
  const change = (key: number, some: Partial<Line>) =>
    setLines((all) => all.map((l) => (l.key === key ? { ...l, ...some } : l)));
  const used = lines.filter((l) => l.name || l.amount || l.accounts.length > 0);
  const whole = minorOf(amount, currency, country);
  const sum = used.reduce((s, l) => s + (priceOf(l.amount || "0", currency, country) ?? 0), 0);
  const { divides } = rateQuestion(main, currency);
  const newRate = currency !== main && (seen === undefined || currency !== start.currency);
  return (
    <ActionForm
      action={saveGrant}
      resetOnSuccess={false}
      aria-label={seen === undefined ? (gift ? W.addGift : W.add) : W.edit}
      className="max-w-4xl"
    >
      <input type="hidden" name="id" value={id} />
      {seen === undefined ? null : <input type="hidden" name="seen" value={seen} />}
      <input
        type="hidden"
        name="lines"
        value={JSON.stringify(
          gift
            ? []
            : used.map(({ name, amount: a, accounts: ids }) => ({
                name,
                amount: a,
                accounts: ids,
              })),
        )}
      />
      <input type="hidden" name="projects" value={JSON.stringify(chosen)} />
      <div className={cn(CARD, "grid gap-x-4 gap-y-5 p-4 sm:grid-cols-2 sm:p-6")}>
        <FormField name="kind" label={W.kind} required className={WIDE}>
          <Select value={kind} onChange={(e) => setKind(e.target.value)}>
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {W.kinds[k]}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField name="name" label={W.name} hint={W.nameHint} required>
          <Input maxLength={120} autoComplete="off" defaultValue={start.name} />
        </FormField>
        <FormField name="code" label={W.code}>
          <Input maxLength={60} autoComplete="off" defaultValue={start.code} />
        </FormField>
        <PersonField
          name="donor"
          nameField="donor_name"
          label={W.donor}
          nameLabel={W.donorName}
          none={W.chooseDonor}
          people={donors}
          value={donor}
          onChange={setDonor}
          required={!gift}
        />
        {booked ? (
          <input type="hidden" name="currency" value={currency} />
        ) : (
          <FormField name="currency" label={W.currency} required>
            <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {currencies.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </FormField>
        )}
        <FormField
          name="amount"
          label={`${gift ? W.amountGift : W.amount}, ${currency}`}
          required={!gift}
        >
          <Input
            inputMode="decimal"
            maxLength={24}
            autoComplete="off"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </FormField>
        <FormField name="starts_on" label={W.starts}>
          <Input type="date" defaultValue={start.starts} />
        </FormField>
        <FormField name="ends_on" label={W.ends}>
          <Input type="date" defaultValue={start.ends} />
        </FormField>
        <FormField name="report_on" label={W.report}>
          <Input type="date" defaultValue={start.report} />
        </FormField>
        {newRate ? (
          <>
            <input type="hidden" name="rate_divides" value={String(divides)} />
            <RateField
              key={currency}
              name="rate"
              label={divides ? W.rate(main, currency) : W.rate(currency, main)}
              hint={W.rateHint}
              currency={currency}
              divides={divides}
              required
            />
            <FormField name="rate_from" label={W.rateFrom} required>
              <Input type="date" defaultValue={start.starts || today} />
            </FormField>
          </>
        ) : null}
        <FormField name="purpose" label={W.purpose} className={WIDE}>
          <Textarea maxLength={1000} rows={2} defaultValue={start.purpose} />
        </FormField>
      </div>

      {gift ? null : (
        <fieldset className={cn(CARD, "min-w-0 p-4 sm:p-6")}>
          <legend className="float-left w-full font-display text-[19px] font-bold">
            {W.budget}
          </legend>
          <p className="clear-both mb-4 text-[15px] text-muted">{W.budgetAbout}</p>
          <ol className="flex flex-col gap-4">
            {lines.map((l, i) => (
              <li
                key={l.key}
                className="grid grid-cols-[minmax(0,1fr)_44px] gap-x-3 gap-y-2.5 border-border max-sm:border-b max-sm:pb-4 sm:grid-cols-[minmax(0,1.2fr)_9.5rem_minmax(0,1.3fr)_44px]"
              >
                <Input
                  aria-label={W.line(i + 1)}
                  placeholder={i === 0 ? W.lineName : undefined}
                  maxLength={120}
                  autoComplete="off"
                  value={l.name}
                  onChange={(e) => change(l.key, { name: e.target.value })}
                  className="max-sm:col-start-1"
                />
                <Input
                  aria-label={`${W.lineAmount} ${i + 1}`}
                  placeholder={i === 0 ? W.lineAmount : undefined}
                  inputMode="decimal"
                  maxLength={24}
                  autoComplete="off"
                  value={l.amount}
                  onChange={(e) => change(l.key, { amount: e.target.value })}
                  className="text-right tabular-nums max-sm:col-start-1"
                />
                <div className="min-w-0 max-sm:col-start-1">
                  <Picker
                    label={W.categoriesOf(i + 1)}
                    empty={W.rest}
                    list={costs}
                    chosen={l.accounts}
                    taken={lines.flatMap((o) => (o.key === l.key ? [] : o.accounts))}
                    onChange={(ids) => change(l.key, { accounts: ids })}
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="max-sm:col-start-2 max-sm:row-start-1"
                  disabled={lines.length === 1}
                  onClick={() => setLines((all) => all.filter((o) => o.key !== l.key))}
                >
                  <X aria-hidden="true" className="size-4" />
                  <span className="sr-only">{W.removeLine(i + 1)}</span>
                </Button>
              </li>
            ))}
          </ol>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                setLines((all) => [
                  ...all,
                  {
                    key: Math.max(...all.map((l) => l.key)) + 1,
                    name: "",
                    amount: "",
                    accounts: [],
                  },
                ])
              }
            >
              <Plus aria-hidden="true" className="size-4" />
              {W.addLine}
            </Button>
            {whole !== null && used.length > 0 ? (
              <p
                role="status"
                className={cn("font-medium", sum === whole ? "text-ink-soft" : "text-danger")}
              >
                {sum === whole
                  ? W.budgetFits
                  : sum < whole
                    ? W.budgetLeft(show.money(whole - sum, currency))
                    : W.budgetOver(show.money(sum - whole, currency))}
              </p>
            ) : null}
          </div>
          <FieldError name="lines" />
        </fieldset>
      )}

      <div className={cn(CARD, "grid gap-x-4 gap-y-5 p-4 sm:grid-cols-2 sm:p-6")}>
        {projects.length > 0 ? (
          <div className={cn(WIDE, "flex flex-col gap-1.5")}>
            <span className="font-medium">{W.projects}</span>
            <Picker
              label={W.projects}
              empty={W.chosen(0)}
              list={projects}
              chosen={chosen}
              onChange={setChosen}
            />
            <p className="text-sm text-muted">{W.projectsHint}</p>
            <FieldError name="projects" />
          </div>
        ) : null}
        <FormField name="account" label={W.account} hint={W.accountHint} className={WIDE}>
          <Select defaultValue={start.account}>
            <option value="">{W.noAccount}</option>
            {options(accounts.map((a) => ({ id: a.id, name: withCurrency(a) })))}
          </Select>
        </FormField>
        <FormField name="counts" label={W.counts} hint={W.countsHint}>
          <Select defaultValue={start.counts}>
            {COUNTS.map((c) => (
              <option key={c} value={c}>
                {W.countsBy[c]}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField name="income" label={W.income}>
          <Select defaultValue={start.income}>
            <option value="">{W.incomeUsual}</option>
            {options(income)}
          </Select>
        </FormField>
      </div>
      <div>
        <SubmitButton size="lg" variant="accent">
          {W.save}
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
