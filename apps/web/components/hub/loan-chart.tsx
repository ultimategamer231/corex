"use client";

import { useState } from "react";
import { loanCopy } from "@/content/hub/calculators";
import type { LoanPlan } from "@/lib/hub/loan";
import { type Currency, formatCents } from "@/lib/hub/money";

/**
 * Each payment as one bar, split into loan and interest. The numbers are in the line under
 * it (point at a bar or tap it) and in the table of every payment.
 */
export function LoanChart({
  plan,
  currency,
  height,
}: {
  plan: LoanPlan;
  currency: Currency;
  height: number;
}) {
  const [picked, setPicked] = useState(0);
  const rows = plan.schedule;
  const row = rows[Math.min(picked, rows.length - 1)];
  const tallest = Math.max(...rows.map((r) => r.payment), 1);
  // 2px of white stay between the two parts.
  const px = (cents: number) => `${((cents / tallest) * (height - 2)).toFixed(1)}px`;
  return (
    <div>
      <div
        role="img"
        aria-label={loanCopy.chartLabel}
        className="flex items-end border-b border-border-strong"
        style={{ height, gap: rows.length > 24 ? 2 : rows.length > 12 ? 4 : 10 }}
        onPointerLeave={() => setPicked(0)}
      >
        {rows.map((r, i) => (
          <div
            key={r.month}
            onPointerEnter={() => setPicked(i)}
            className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-0.5"
          >
            <span
              className="w-full max-w-6 rounded-t bg-data-2 transition-[height] duration-200 ease-out-soft"
              style={{ height: px(r.interest) }}
            />
            <span
              className="w-full max-w-6 bg-data-1 transition-[height] duration-200 ease-out-soft"
              style={{ height: px(r.principal) }}
            />
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-soft">
        {(
          [
            ["bg-data-1", loanCopy.keyLoan],
            ["bg-data-2", loanCopy.keyInterest],
          ] as const
        ).map(([color, name]) => (
          <span key={name} className="inline-flex items-center gap-2">
            <span aria-hidden="true" className={`size-3 rounded-[3px] ${color}`} />
            {name}
          </span>
        ))}
      </div>
      {row ? (
        <p className="mt-1.5 min-h-[42px] text-sm text-muted tabular-nums">
          {loanCopy.month(
            row.month,
            formatCents(row.principal, currency),
            formatCents(row.interest, currency),
          )}
        </p>
      ) : null}
    </div>
  );
}
