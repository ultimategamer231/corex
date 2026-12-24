"use client";

import { money } from "@corex/product/format";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { cn } from "@corex/ui/lib/utils";
import { useState } from "react";
import { sendToCashier } from "@/app/(app)/plans/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { majorText, typedMinor } from "@/lib/clinic";
import { MAX_PARTS, splitParts } from "@/lib/plans";

type Way = "once" | "sessions" | "parts";

/** All at once, session by session, or in parts that add up to the price. */
export function PlanPayment({
  planId,
  currency,
  total,
  today,
  sessions,
  start = "once",
}: {
  planId: string;
  currency: string;
  total: number;
  today: string;
  /** What paying by session means for this plan; null when it has only products. */
  sessions: string | null;
  start?: Way;
}) {
  const [way, setWay] = useState<Way>(start);
  const fresh = (count: number) =>
    splitParts(total, count, today).map((p) => ({
      due: p.due_on,
      amount: majorText(p.amount_minor),
    }));
  const [parts, setParts] = useState(() => fresh(3));
  const sum = parts.reduce((all, p) => all + typedMinor(p.amount, currency), 0);
  const ways: { id: Way; label: string; detail: string }[] = [
    { id: "once", label: "All at once", detail: `${money(total, currency)} today` },
    ...(sessions ? [{ id: "sessions" as const, label: "Each session", detail: sessions }] : []),
    { id: "parts", label: "In parts", detail: "Smaller payments on set days" },
  ];
  const change = (i: number, to: Partial<(typeof parts)[number]>) =>
    setParts((all) => all.map((p, n) => (n === i ? { ...p, ...to } : p)));
  return (
    <ActionForm action={sendToCashier} resetOnSuccess={false} aria-label="How the patient pays">
      <input type="hidden" name="id" value={planId} />
      <input type="hidden" name="currency" value={currency} />
      <fieldset>
        <legend className="sr-only">How will the patient pay?</legend>
        <div className="grid gap-3 sm:grid-cols-3">
          {ways.map((w) => (
            <label
              key={w.id}
              className={cn(
                "grid min-h-11 cursor-pointer grid-cols-[auto_minmax(0,1fr)] gap-x-3 rounded-lg border p-4",
                way === w.id ? "border-primary bg-tint" : "border-border-strong bg-background",
              )}
            >
              <input
                type="radio"
                name="pay_how"
                value={w.id}
                checked={way === w.id}
                onChange={() => setWay(w.id)}
                className="mt-0.5 size-5 accent-primary"
              />
              <span className="font-semibold">{w.label}</span>
              <span className="col-start-2 text-sm text-ink-soft">{w.detail}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {way === "parts" ? (
        <div className="flex flex-col gap-3">
          <label className="flex w-48 flex-col gap-1.5">
            <span className="text-[15px] font-semibold">Number of payments</span>
            <Select
              value={String(parts.length)}
              onChange={(e) => setParts(fresh(Number(e.target.value)))}
            >
              {Array.from({ length: MAX_PARTS - 1 }, (_, i) => i + 2).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          </label>
          {parts.map((p, i) => (
            <fieldset key={i} className="grid grid-cols-2 gap-3 sm:max-w-md">
              <legend className="mb-1 text-sm font-semibold text-muted">Payment {i + 1}</legend>
              <FormField name={`due_${i}`} label="When" required>
                <Input
                  type="date"
                  min={today}
                  value={p.due}
                  onChange={(e) => change(i, { due: e.target.value })}
                />
              </FormField>
              <FormField name={`amount_${i}`} label={`Amount (${currency})`} required>
                <Input
                  inputMode="decimal"
                  autoComplete="off"
                  value={p.amount}
                  onChange={(e) => change(i, { amount: e.target.value })}
                />
              </FormField>
            </fieldset>
          ))}
          <p aria-live="polite" className={cn("font-semibold", sum !== total && "text-danger")}>
            {sum === total
              ? `Adds up to ${money(total, currency)}.`
              : `${money(Math.abs(total - sum), currency)} ${sum < total ? "is missing" : "too much"}: the payments must add up to ${money(total, currency)}.`}
          </p>
        </div>
      ) : null}
      <div>
        <SubmitButton variant="accent" pendingLabel="Sending...">
          Send to the cashier
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
