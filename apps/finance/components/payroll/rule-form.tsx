"use client";

import { Button, buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Plus, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { saveRule } from "@/app/(app)/payroll/rule-actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { Tick } from "@/components/closing/tick";
import { FieldError } from "@/components/money/fields";
import type { OwedKey, RuleKind } from "@/lib/pay-rules";
import { words } from "@/words";

const W = words.payroll;

export type RuleStart = {
  name: string;
  authority: string;
  kind: RuleKind | "";
  owed: OwedKey | "";
  active: boolean;
  /** Year and month. */
  from: string;
  currency: string;
  steps: { from: string; percent: string }[];
  period: string;
  way: string;
  first_month: number;
  settle: boolean;
  employee: string;
  employer: string;
  ceiling: string;
  counts_on: string;
  lowers_tax: boolean;
  due_day: string;
  source: string;
};

const choices = (list: Record<string, string>) =>
  Object.entries(list).map(([value, label]) => (
    <option key={value} value={value}>
      {label}
    </option>
  ));

/** A tax or a part of the law, with its rate from a month on (FIN-51). */
export function RuleForm({
  id,
  start,
  known,
  currencies,
  months,
}: {
  id: string;
  start: RuleStart;
  /** It is there already: then what it is stays, and its rate can change. */
  known: boolean;
  currencies: string[];
  /** The names of the twelve months. */
  months: string[];
}) {
  const [kind, setKind] = useState(start.kind);
  const [period, setPeriod] = useState(start.period);
  const [currency, setCurrency] = useState(start.currency);
  const [steps, setSteps] = useState(() =>
    (start.steps.length > 0 ? start.steps : [{ from: "", percent: "" }]).map((s, key) => ({
      ...s,
      key,
    })),
  );
  const change = (key: number, now: { from?: string; percent?: string }) =>
    setSteps((all) => all.map((s) => (s.key === key ? { ...s, ...now } : s)));
  return (
    <ActionForm
      action={saveRule}
      resetOnSuccess={false}
      aria-label={W.rule}
      className="flex flex-col gap-6"
    >
      <input type="hidden" name="id" value={id} />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField name="name" label={W.rule} hint={W.ruleHint} required>
          <Input maxLength={80} autoComplete="off" defaultValue={start.name} />
        </FormField>
        <FormField name="authority" label={W.ruleAuthority} hint={W.ruleAuthorityHint}>
          <Input maxLength={80} autoComplete="off" defaultValue={start.authority} />
        </FormField>
        <FormField name="owed" label={W.ruleOwed} required>
          <Select defaultValue={start.owed}>
            <option value="">{words.money.choose}</option>
            {choices(W.ruleOweds)}
          </Select>
        </FormField>
        {known ? (
          <input type="hidden" name="kind" value={kind} />
        ) : (
          <FormField name="kind" label={W.ruleKind} required>
            <Select value={kind} onChange={(e) => setKind(e.target.value as RuleKind)}>
              <option value="">{words.money.choose}</option>
              {choices(W.ruleKinds)}
            </Select>
          </FormField>
        )}
        <FormField name="from" label={W.ruleFrom} hint={W.ruleFromHint} required>
          <Input type="month" defaultValue={start.from} />
        </FormField>
        <FormField name="due_day" label={W.ruleDueDay}>
          <Input
            inputMode="numeric"
            maxLength={2}
            autoComplete="off"
            defaultValue={start.due_day}
          />
        </FormField>
      </div>

      {kind === "steps" ? (
        <fieldset className="flex min-w-0 flex-col gap-3 border-t border-border pt-5">
          <legend className="float-left mb-1 font-display text-[17px] font-bold">
            {W.ruleSteps}
          </legend>
          <p className="clear-both text-[15px] text-muted">{W.ruleStepsAbout}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField name="currency" label={W.ruleCurrency} required>
              <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
                {currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </FormField>
            <FormField name="period" label={W.rulePeriod} required>
              <Select value={period} onChange={(e) => setPeriod(e.target.value)}>
                {choices(W.rulePeriods)}
              </Select>
            </FormField>
          </div>
          <ol className="flex max-w-xl flex-col gap-2.5">
            {steps.map((s, i) => (
              <li key={s.key} className="flex items-end gap-2.5">
                <label className="flex min-w-0 flex-[1.6] flex-col gap-1.5 text-sm font-medium">
                  {`${W.ruleStepFrom}, ${currency}`}
                  <Input
                    name="step_from"
                    inputMode="decimal"
                    autoComplete="off"
                    className="tabular-nums"
                    value={s.from}
                    onChange={(e) => change(s.key, { from: e.target.value })}
                  />
                </label>
                <label className="flex min-w-0 flex-1 flex-col gap-1.5 text-sm font-medium">
                  {W.ruleStepPercent}
                  <Input
                    name="step_percent"
                    inputMode="decimal"
                    autoComplete="off"
                    className="tabular-nums"
                    value={s.percent}
                    onChange={(e) => change(s.key, { percent: e.target.value })}
                  />
                </label>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={steps.length === 1}
                  aria-label={W.ruleStepRemove(i + 1)}
                  onClick={() => setSteps((all) => all.filter((x) => x.key !== s.key))}
                >
                  <X aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ol>
          <FieldError name="steps" />
          <div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={steps.length >= 19}
              onClick={() =>
                setSteps((all) => [
                  ...all,
                  { from: "", percent: "", key: Math.max(...all.map((x) => x.key)) + 1 },
                ])
              }
            >
              <Plus aria-hidden="true" />
              {W.ruleStepAdd}
            </Button>
          </div>
          {period === "year" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField name="way" label={W.ruleWay} hint={W.ruleWayHint} required>
                <Select defaultValue={start.way}>{choices(W.ruleWays)}</Select>
              </FormField>
              <FormField name="first_month" label={W.ruleYear} required>
                <Select defaultValue={String(start.first_month)}>
                  {months.map((name, i) => (
                    <option key={name} value={i + 1}>
                      {name}
                    </option>
                  ))}
                </Select>
              </FormField>
              <div className="sm:col-span-2">
                <Tick name="settle" checked={start.settle}>
                  {W.ruleSettle}
                </Tick>
              </div>
            </div>
          ) : null}
        </fieldset>
      ) : null}

      {kind === "share" ? (
        <div className="grid gap-4 border-t border-border pt-5 sm:grid-cols-2">
          <FormField name="employee" label={W.ruleEmployee}>
            <Input
              inputMode="decimal"
              maxLength={10}
              autoComplete="off"
              defaultValue={start.employee}
            />
          </FormField>
          <FormField name="employer" label={W.ruleEmployer}>
            <Input
              inputMode="decimal"
              maxLength={10}
              autoComplete="off"
              defaultValue={start.employer}
            />
          </FormField>
          <FormField name="counts_on" label={W.ruleOn} required>
            <Select defaultValue={start.counts_on}>{choices(W.ruleOns)}</Select>
          </FormField>
          <div className="grid grid-cols-[1fr_6.5rem] items-start gap-2.5">
            <FormField name="ceiling" label={W.ruleCeiling} hint={W.ruleCeilingHint}>
              <Input inputMode="decimal" autoComplete="off" defaultValue={start.ceiling} />
            </FormField>
            <FormField name="currency" label={W.currency} required>
              <Select defaultValue={start.currency}>
                {currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </FormField>
          </div>
          <div className="sm:col-span-2">
            <Tick name="lowers_tax" checked={start.lowers_tax}>
              {W.ruleLowers}
            </Tick>
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 border-t border-border pt-5 sm:grid-cols-2">
        <FormField name="source" label={W.ruleSource} hint={W.ruleSourceHint}>
          <Input maxLength={300} autoComplete="off" defaultValue={start.source} />
        </FormField>
        {known ? (
          <FormField name="active" label={W.ruleUse} required>
            <Select defaultValue={String(start.active)}>
              <option value="true">{W.yes}</option>
              <option value="false">{W.no}</option>
            </Select>
          </FormField>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-3">
        <SubmitButton variant="accent">{W.ruleSave}</SubmitButton>
        <Link href="/payroll/components" className={buttonVariants({ variant: "ghost" })}>
          {words.buttons.cancel}
        </Link>
      </div>
    </ActionForm>
  );
}
