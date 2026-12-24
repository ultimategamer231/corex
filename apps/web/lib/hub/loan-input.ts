import { type LoanInput, loanLimits, readNumber } from "./loan";

/** What is typed in the loan boxes, as text. */
export type LoanText = { amount: string; rate: string; months: string };

export const loanStart: LoanText = { amount: "500", rate: "3", months: "6" };

export type LoanNumbers = Omit<LoanInput, "kind">;

/** The three numbers, each null when it cannot be used. */
export function readLoan(text: LoanText) {
  const amount = readNumber(text.amount, 1, loanLimits.cents / 100);
  const months = readNumber(text.months, 1, loanLimits.months);
  return {
    amountCents: amount === null ? null : Math.round(amount * 100),
    monthlyRate: readNumber(text.rate, 0, loanLimits.ratePercent),
    months: months !== null && Number.isInteger(months) ? months : null,
  };
}

/** All three, or null while one is missing. */
export function completeLoan(numbers: ReturnType<typeof readLoan>): LoanNumbers | null {
  const { amountCents, monthlyRate, months } = numbers;
  if (amountCents === null || monthlyRate === null || months === null) return null;
  return { amountCents, monthlyRate, months };
}

/** The address of the full calculator with the same numbers filled in. */
export function loanHref(text: LoanText): string {
  return `/hub/loan-calculator?${new URLSearchParams(text).toString()}`;
}
