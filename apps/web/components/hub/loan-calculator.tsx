"use client";

import { Button } from "@corex/ui/components/button";
import { Printer } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { loanCopy as copy } from "@/content/hub/calculators";
import { type InterestKind, loanPlan } from "@/lib/hub/loan";
import { completeLoan, loanStart, type LoanText, readLoan } from "@/lib/hub/loan-input";
import { type Currency, formatCents } from "@/lib/hub/money";
import { Container } from "../layout";
import { LoanChart } from "./loan-chart";
import { BigAmount, Choice, NumberField, NumberTable } from "./parts";

/** Starts with the numbers from the hub's front page when it sent some along. */
export function LoanCalculatorFromAddress() {
  const params = useSearchParams();
  return (
    <LoanCalculator
      start={{
        amount: params.get("amount")?.slice(0, 20) ?? loanStart.amount,
        rate: params.get("rate")?.slice(0, 20) ?? loanStart.rate,
        months: params.get("months")?.slice(0, 20) ?? loanStart.months,
      }}
    />
  );
}

export function LoanCalculator({ start = loanStart }: { start?: LoanText }) {
  const [text, setText] = useState(start);
  const [currency, setCurrency] = useState<Currency>("USD");
  const [kind, setKind] = useState<InterestKind>("reducing");
  const set = (key: keyof LoanText) => (value: string) =>
    setText((old) => ({ ...old, [key]: value }));

  const numbers = readLoan(text);
  const loan = completeLoan(numbers);
  const plans = loan
    ? {
        reducing: loanPlan({ ...loan, kind: "reducing" }),
        flat: loanPlan({ ...loan, kind: "flat" }),
      }
    : null;
  const plan = plans?.[kind];
  const money = (cents: number) => formatCents(cents, currency);
  const difference = plans ? plans.flat.total - plans.reducing.total : 0;
  const last = plan?.schedule.at(-1)?.payment;

  return (
    <>
      <Container className="relative -mt-[clamp(150px,14vw,200px)] print:mt-0">
        <div className="grid grid-cols-[minmax(0,1fr)] overflow-hidden rounded-[20px] border border-border bg-background shadow-[0_40px_80px_-36px_rgb(5_47_45/0.5)] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] print:border-0 print:shadow-none">
          <div className="flex flex-col gap-5 bg-surface p-[clamp(20px,3vw,40px)]">
            <Choice
              label={copy.currency}
              value={currency}
              onChange={setCurrency}
              options={[
                { value: "USD", name: "USD" },
                { value: "LRD", name: "LRD" },
              ]}
            />
            <NumberField
              label={copy.amount}
              value={text.amount}
              onChange={set("amount")}
              error={numbers.amountCents === null ? copy.errors.amount : null}
            />
            <div className="grid grid-cols-2 items-start gap-3.5">
              <NumberField
                label={copy.rate}
                value={text.rate}
                onChange={set("rate")}
                error={numbers.monthlyRate === null ? copy.errors.rate : null}
              />
              <NumberField
                label={copy.months}
                value={text.months}
                onChange={set("months")}
                error={numbers.months === null ? copy.errors.months : null}
              />
            </div>
            <Choice
              label={copy.kind}
              value={kind}
              onChange={setKind}
              options={(["reducing", "flat"] as const).map((value) => ({
                value,
                name: copy.kinds[value].name,
                note: plans ? money(plans[value].payment) : undefined,
              }))}
            />
            <p className="min-h-[46px] text-[15px] text-ink-soft">{copy.kinds[kind].text}</p>
          </div>
          <div className="p-[clamp(20px,3.4vw,48px)]">
            {plan ? (
              <>
                <div role="status">
                  <p className="text-[17px] text-ink-soft">{copy.payLabel}</p>
                  <BigAmount max="clamp(56px, 7.4vw, 100px)">{money(plan.payment)}</BigAmount>
                  <p className="mt-2.5 flex flex-wrap gap-x-8 gap-y-1.5 text-[17px] text-ink-soft tabular-nums">
                    <span>
                      <strong className="text-ink">{money(plan.interest)}</strong> {copy.interest}
                    </span>{" "}
                    <span>
                      <strong className="text-ink">{money(plan.total)}</strong> {copy.total}
                    </span>
                  </p>
                  {last !== undefined && last !== plan.payment ? (
                    <p className="mt-1.5 text-[15px] text-ink-soft">
                      {copy.lastPayment(money(last))}
                    </p>
                  ) : null}
                </div>
                <div className="mt-8">
                  <LoanChart plan={plan} currency={currency} height={170} />
                </div>
                <p className="mt-1.5 font-display text-xl leading-snug font-bold tracking-[-0.015em]">
                  {difference <= 0
                    ? copy.same
                    : kind === "flat"
                      ? copy.reducingSaves(money(difference))
                      : copy.flatCosts(money(difference))}
                </p>
              </>
            ) : (
              <p role="status" className="text-lg text-ink-soft">
                {copy.waiting}
              </p>
            )}
          </div>
        </div>
      </Container>
      {plan ? (
        <section aria-labelledby="payments-title">
          <Container className="py-[clamp(56px,8vw,112px)] print:py-6">
            <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
              <h2
                id="payments-title"
                className="text-[clamp(30px,3.4vw,44px)] leading-[1.06] font-extrabold tracking-[-0.03em]"
              >
                {copy.tableTitle}
              </h2>
              <Button
                variant="outline"
                size="lg"
                className="print:hidden"
                onClick={() => window.print()}
              >
                <Printer aria-hidden="true" />
                {copy.print}
              </Button>
            </div>
            <NumberTable
              labelledBy="payments-title"
              columns={copy.columns}
              rows={plan.schedule.map((row) => [
                String(row.month),
                money(row.payment),
                money(row.interest),
                money(row.principal),
                money(row.balance),
              ])}
            />
            <p className="mt-4 max-w-[760px] text-[15px] text-ink-soft">{copy.note}</p>
            <p className="mt-2 max-w-[760px] text-[15px] text-ink-soft print:hidden">
              {copy.lender.text}{" "}
              <a
                href={copy.lender.href}
                rel="noopener"
                className="font-semibold text-primary underline underline-offset-4"
              >
                {copy.lender.link}
              </a>
            </p>
          </Container>
        </section>
      ) : null}
    </>
  );
}
