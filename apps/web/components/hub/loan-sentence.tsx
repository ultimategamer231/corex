"use client";

import Link from "next/link";
import { useState } from "react";
import { loanCopy } from "@/content/hub/calculators";
import { loanPlan } from "@/lib/hub/loan";
import { completeLoan, loanHref, loanStart, type LoanText, readLoan } from "@/lib/hub/loan-input";
import { formatCents } from "@/lib/hub/money";
import { LoanChart } from "./loan-chart";
import { BigAmount } from "./parts";

const copy = loanCopy.sentence;

/** The hub's front page: a loan as one sentence, with numbers to change. */
export function LoanSentence() {
  const [text, setText] = useState<LoanText>(loanStart);
  const numbers = readLoan(text);
  const loan = completeLoan(numbers);
  const plan = loan ? loanPlan({ ...loan, kind: "reducing" }) : null;

  const blank = (key: keyof LoanText, label: string, wrong: boolean, least: number) => (
    <input
      aria-label={label}
      inputMode="decimal"
      autoComplete="off"
      value={text[key]}
      aria-invalid={wrong || undefined}
      aria-describedby={wrong ? "loan-wait" : undefined}
      onChange={(event) => setText((old) => ({ ...old, [key]: event.target.value }))}
      className="mx-1 inline-block h-[1.24em] min-h-[46px] max-w-full rounded-t-lg border-b-4 border-accent bg-tint px-[0.12em] text-center align-baseline tracking-[inherit] text-primary-dark aria-invalid:border-danger"
      style={{ width: `${Math.max(least, text[key].length) * 0.64 + 0.5}em` }}
    />
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-center lg:gap-20">
      <div>
        <h2 id="loan-title" className="font-sans text-[17px] font-semibold text-ink-soft">
          {copy.title}
        </h2>
        <div className="mt-4 font-display text-[clamp(32px,4.3vw,56px)] leading-normal font-extrabold tracking-[-0.03em]">
          {copy.borrow}
          {blank("amount", copy.amountLabel, numbers.amountCents === null, 3)} {copy.at}{" "}
          {blank("rate", copy.rateLabel, numbers.monthlyRate === null, 1)}
          {copy.percent} {blank("months", copy.monthsLabel, numbers.months === null, 1)}{" "}
          {copy.months}
        </div>
        <p className="mt-5 text-ink-soft">{copy.hint}</p>
      </div>
      <div>
        {plan ? (
          <>
            <div role="status">
              <BigAmount max="clamp(56px, 6.4vw, 84px)">{formatCents(plan.payment)}</BigAmount>
              <p className="mt-2.5 text-[17px] text-ink-soft">
                {copy.eachMonth} {copy.ofInterest(formatCents(plan.interest))}
              </p>
            </div>
            <div className="mt-8">
              <LoanChart plan={plan} currency="USD" height={150} />
            </div>
            <Link
              href={loanHref(text)}
              prefetch={false}
              className="inline-flex min-h-11 items-center text-[17px] font-bold text-primary underline decoration-2 underline-offset-[5px]"
            >
              {copy.link}
            </Link>
          </>
        ) : (
          <p id="loan-wait" role="status" className="text-lg text-ink-soft">
            {loanCopy.waiting}
          </p>
        )}
      </div>
    </div>
  );
}
