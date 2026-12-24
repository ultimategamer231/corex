"use client";

import type { Currency } from "@corex/core/money";
import { Button } from "@corex/ui/components/button";
import { Field } from "@corex/ui/components/field";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { saveCard } from "@/app/(app)/card/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { StampCard } from "@/components/stamp-card";
import type { BusinessKind, Words } from "@/lib/business";
import { amount, cardSummary, giftName, ordinal, type Step, stepSentence } from "@/lib/card";
import { cardCost } from "@/lib/cost";
import type { Program } from "@/lib/program";
import { CARD_SIZES, readReward, REWARD_DAYS, type RewardDraft } from "@/lib/program-form";
import { amountField, amountInput } from "@/lib/schemas";

type Row = RewardDraft & { key: number };

const KINDS: Record<Step["kind"], string> = {
  percent: "Percent off",
  amount: "Amount off",
  item: "A free item",
};

const toRow = (s: Step, key: number): Row => ({
  key,
  visit: String(s.visit_no),
  kind: s.kind,
  percent: s.percent === null ? "" : String(s.percent),
  amount: amountInput(s.amount_minor),
  item: s.item ?? "",
  max: amountInput(s.max_minor),
});

const withValue = (list: readonly number[], value: number) =>
  [...new Set([...list, value])].sort((a, b) => a - b);

/** Rewards and rules on the left; how the card looks and what it costs on the right. */
export function CardEditor({
  program,
  currency,
  words,
  business,
  canSave,
}: {
  program: Program;
  currency: Currency;
  words: Words;
  business: BusinessKind;
  canSave: boolean;
}) {
  const [rows, setRows] = useState<Row[]>(() => program.steps.map(toRow));
  const [size, setSize] = useState(program.card_size);
  const [bill, setBill] = useState("20.00");

  const change = (key: number, part: Partial<RewardDraft>) =>
    setRows((list) => list.map((r) => (r.key === key ? { ...r, ...part } : r)));

  const read = rows.map((r) => ({ key: r.key, result: readReward(r, size) }));
  const steps = read
    .flatMap(({ result }) => ("step" in result ? [result.step] : []))
    .sort((a, b) => a.visit_no - b.visit_no);
  const billMinor = amountField("").safeParse(bill).data;
  const cost = billMinor === undefined ? null : cardCost(BigInt(billMinor), size, steps);
  const seen = Math.max(0, (steps[0]?.visit_no ?? 1) - 1);

  function addReward() {
    const taken = new Set(rows.map((r) => Number(r.visit)));
    let visit = size;
    while (visit > 2 && taken.has(visit)) visit -= 1;
    setRows((list) => [
      ...list,
      {
        key: Math.max(0, ...list.map((r) => r.key + 1)),
        visit: String(visit),
        kind: "percent",
        percent: "20",
        amount: "",
        item: "",
        max: "",
      },
    ]);
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <ActionForm
        action={saveCard}
        resetOnSuccess={false}
        aria-label="Stamp card"
        className="min-w-0 gap-6"
      >
        <input
          type="hidden"
          name="rewards"
          value={JSON.stringify(rows.map(({ key: _key, ...r }) => r))}
        />
        <section
          aria-labelledby="rewards-title"
          className="flex flex-col gap-4 rounded-xl border border-border bg-background p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="rewards-title" className="text-lg font-bold">
              Rewards
            </h2>
            <Button variant="secondary" size="sm" onClick={addReward} disabled={rows.length >= 10}>
              <Plus aria-hidden="true" />
              Add a reward
            </Button>
          </div>
          {rows.map((row, i) => {
            const result = read[i]?.result;
            const step = result && "step" in result ? result.step : null;
            const problem = result && "message" in result ? result : null;
            const id = (box: string) => `${box}-${row.key}`;
            const error = (box: keyof RewardDraft) =>
              problem?.box === box ? problem.message : undefined;
            const twice = rows.some((r) => r.key !== row.key && r.visit === row.visit);
            return (
              <fieldset
                key={row.key}
                className="flex min-w-0 flex-col gap-3 rounded-xl border border-border p-4"
              >
                <legend className="sr-only">Reward {i + 1}</legend>
                <div className="flex items-start justify-between gap-3">
                  <p className="font-semibold">
                    {step ? capital(stepSentence(step, currency, words)) : `Reward ${i + 1}`}
                  </p>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="-mt-2 -mr-2"
                    aria-label={`Remove reward ${i + 1}`}
                    disabled={rows.length === 1}
                    onClick={() => setRows((list) => list.filter((r) => r.key !== row.key))}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field
                    name="_visit"
                    id={id("visit")}
                    label={`On ${words.visit}`}
                    error={error("visit") ?? (twice ? "Give each reward its own visit" : undefined)}
                  >
                    <Input
                      type="number"
                      min={2}
                      max={size}
                      value={row.visit}
                      onChange={(e) => change(row.key, { visit: e.target.value })}
                    />
                  </Field>
                  <Field name="_kind" id={id("kind")} label="Reward">
                    <Select
                      value={row.kind}
                      onChange={(e) => change(row.key, { kind: e.target.value as Step["kind"] })}
                    >
                      {Object.entries(KINDS).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  {row.kind === "percent" ? (
                    <>
                      <Field
                        name="_percent"
                        id={id("percent")}
                        label="Discount in percent"
                        error={error("percent")}
                      >
                        <Input
                          type="number"
                          min={1}
                          max={100}
                          value={row.percent}
                          onChange={(e) => change(row.key, { percent: e.target.value })}
                        />
                      </Field>
                      <Field
                        name="_max"
                        id={id("max")}
                        label={`Most you give (${currency})`}
                        hint="Empty means no limit."
                        error={error("max")}
                      >
                        <Input
                          inputMode="decimal"
                          value={row.max}
                          onChange={(e) => change(row.key, { max: e.target.value })}
                        />
                      </Field>
                    </>
                  ) : row.kind === "amount" ? (
                    <Field
                      name="_amount"
                      id={id("amount")}
                      label={`Discount (${currency})`}
                      error={error("amount")}
                    >
                      <Input
                        inputMode="decimal"
                        value={row.amount}
                        onChange={(e) => change(row.key, { amount: e.target.value })}
                      />
                    </Field>
                  ) : (
                    <Field name="_item" id={id("item")} label="What it is" error={error("item")}>
                      <Input
                        value={row.item}
                        maxLength={80}
                        placeholder="Free coffee"
                        onChange={(e) => change(row.key, { item: e.target.value })}
                      />
                    </Field>
                  )}
                </div>
              </fieldset>
            );
          })}
        </section>
        <section
          aria-labelledby="rules-title"
          className="flex flex-col gap-4 rounded-xl border border-border bg-background p-5"
        >
          <h2 id="rules-title" className="text-lg font-bold">
            Rules
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField name="card_size" label="A full card has">
              <Select value={size} onChange={(e) => setSize(Number(e.target.value))}>
                {withValue(CARD_SIZES, program.card_size).map((n) => (
                  <option key={n} value={n}>
                    {n} {words.visits}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField name="min_bill" label={`Smallest ${words.bill} for a stamp (${currency})`}>
              <Input inputMode="decimal" defaultValue={amountInput(program.min_bill_minor)} />
            </FormField>
            <FormField name="stamps_per_day" label="Stamps per guest">
              <Select defaultValue={program.stamps_per_day}>
                <option value={1}>1 a day</option>
                <option value={2}>2 a day</option>
                <option value={3}>3 a day</option>
              </Select>
            </FormField>
            <FormField name="reward_days" label="A reward is valid for">
              <Select defaultValue={program.reward_days}>
                {withValue(REWARD_DAYS, program.reward_days).map((n) => (
                  <option key={n} value={n}>
                    {n} days
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField name="birthday_item" label="Birthday treat" hint="Empty turns it off.">
              <Input defaultValue={program.birthday_item ?? ""} maxLength={80} />
            </FormField>
            <FormField
              name="referral_item"
              label="For bringing a friend"
              hint="Given after the friend's first stamp. Empty turns it off."
            >
              <Input defaultValue={program.referral_item ?? ""} maxLength={80} />
            </FormField>
          </div>
          <p className="text-sm text-muted">
            Changes count for new cards. Guests keep the rewards on a card they already started.
          </p>
        </section>
        {canSave ? (
          <SubmitButton variant="accent" size="lg" className="self-start">
            Save the card
          </SubmitButton>
        ) : null}
      </ActionForm>
      <div className="flex min-w-0 flex-col gap-6 lg:sticky lg:top-24">
        <div className="flex flex-col gap-2">
          <h2 className="text-lg font-bold">How guests see it</h2>
          <StampCard
            {...cardSummary({ steps, stamps: seen, card_size: size }, currency, words)}
            stamps={seen}
            size={size}
            steps={steps.filter((s) => s.visit_no <= size)}
            business={business}
          />
        </div>
        <section
          aria-labelledby="cost-title"
          className="flex flex-col gap-3 rounded-xl border border-border bg-background p-5"
        >
          <h2 id="cost-title" className="text-lg font-bold">
            What a full card costs you
          </h2>
          <Field name="_average" id="average" label={`Average ${words.bill} (${currency})`}>
            <Input
              inputMode="decimal"
              value={bill}
              onChange={(e) => setBill(e.target.value)}
              className="max-w-40"
            />
          </Field>
          {cost ? (
            <>
              <dl className="flex flex-col text-[15px] tabular-nums">
                <CostLine
                  label={`${size} ${words.visits} at full price`}
                  value={amount(Number(cost.full), currency)}
                />
                {cost.off.map((o) => {
                  const step = steps.find((s) => s.visit_no === o.visit_no);
                  return (
                    <CostLine
                      key={o.visit_no}
                      label={`${ordinal(o.visit_no)}: ${step ? giftName(step, currency) : ""}`}
                      value={`-${amount(Number(o.minor), currency)}`}
                    />
                  );
                })}
                <CostLine
                  label="You receive"
                  value={amount(Number(cost.received), currency)}
                  strong
                />
              </dl>
              <p className="text-sm text-ink-soft">
                A full card costs you <strong>{cost.percent}%</strong> of what the guest pays for.
                {steps.some((s) => s.kind === "item") ? " Free items are not counted." : ""}
              </p>
            </>
          ) : (
            <p className="text-sm text-muted">Enter an amount to see the cost.</p>
          )}
        </section>
      </div>
    </div>
  );
}

function CostLine({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div
      className={`flex justify-between gap-3 border-b border-border-subtle py-2 last:border-0 ${strong ? "font-bold" : ""}`}
    >
      <dt>{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
