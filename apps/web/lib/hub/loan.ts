// Loan repayments in whole cents. Two ways to charge interest (docs/business-hub-plan.md 6).

export type InterestKind = "reducing" | "flat";

export const loanLimits = { cents: 100_000_000_00, months: 60, ratePercent: 100 } as const;

export type LoanInput = {
  /** The loan, in whole cents. */
  amountCents: number;
  /** Interest a month, in percent (3 is 3%). */
  monthlyRate: number;
  months: number;
  kind: InterestKind;
};

export type LoanPayment = {
  month: number;
  payment: number;
  interest: number;
  principal: number;
  /** Still owed after this payment. */
  balance: number;
};

export type LoanPlan = {
  /** What is paid each month. The last payment can differ by a few cents. */
  payment: number;
  interest: number;
  total: number;
  schedule: LoanPayment[];
};

/**
 * The payment plan. Every payment is in whole cents and the last one takes the rounding,
 * so the parts always add up to the loan and the total exactly.
 */
export function loanPlan({ amountCents, monthlyRate, months, kind }: LoanInput): LoanPlan {
  const rate = monthlyRate / 100;
  const flatInterest = Math.round(amountCents * rate * months);
  const payment =
    kind === "flat"
      ? Math.round((amountCents + flatInterest) / months)
      : rate === 0
        ? Math.round(amountCents / months)
        : Math.round((amountCents * rate) / (1 - (1 + rate) ** -months));

  const schedule: LoanPayment[] = [];
  let balance = amountCents;
  let flatLeft = flatInterest;
  for (let month = 1; month <= months; month++) {
    const last = month === months;
    const interest =
      kind === "flat"
        ? last
          ? flatLeft
          : Math.min(flatLeft, Math.round(amountCents * rate))
        : Math.round(balance * rate);
    const principal = last ? balance : Math.min(balance, Math.max(0, payment - interest));
    balance -= principal;
    flatLeft -= interest;
    schedule.push({ month, payment: principal + interest, interest, principal, balance });
  }
  const interest = schedule.reduce((sum, row) => sum + row.interest, 0);
  return { payment, interest, total: amountCents + interest, schedule };
}

/** Numbers as people type them: "1,500.50", " 500 ". Null when it is not a number in range. */
export function readNumber(text: string, min: number, max: number): number | null {
  const clean = text.replace(/[,\s]/g, "");
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(clean)) return null;
  const value = Number(clean);
  return value >= min && value <= max ? value : null;
}
