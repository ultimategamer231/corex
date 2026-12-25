"use client";

import { Button } from "@corex/ui/components/button";
import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import Link from "next/link";
import { useState } from "react";
import { planCopy as copy } from "@/content/hub/calculators";
import { formatUsd, prices } from "@/content/pricing";
import { readNumber } from "@/lib/hub/loan";
import { formatShort } from "@/lib/hub/money";
import { type Billing, ownCostLimit, planCost, planYears } from "@/lib/hub/plan-cost";
import { Container } from "../layout";
import { BigAmount, Choice, NumberField, NumberTable } from "./parts";

const exampleCosts = { hosting: "240", support: "300" };
const cents = (text: string) => {
  const value = readNumber(text, 0, ownCostLimit);
  return value === null ? null : Math.round(value * 100);
};

export function PlanCalculator() {
  const [id, setId] = useState(prices[0]?.id ?? "finance");
  const [years, setYears] = useState<number>(planYears.start);
  const [billing, setBilling] = useState<Billing>("year");
  const [costs, setCosts] = useState(exampleCosts);
  const price = prices.find((row) => row.id === id);
  if (!price) return null;

  const pick = (next: string) => {
    const row = prices.find((p) => p.id === next);
    if (!row) return;
    setId(row.id);
    if (!row.monthly) setBilling("year");
    // Where Corex has a price for looking after it, start from that.
    setCosts((old) => ({
      ...old,
      support: row.maintenance ? String(row.maintenance.year) : exampleCosts.support,
    }));
  };

  const hostingCents = cents(costs.hosting);
  const supportCents = cents(costs.support);
  const table =
    hostingCents === null || supportCents === null
      ? null
      : planCost(price, { hostingCents, supportCents }, years, billing);
  const result = table?.at(-1);
  const own = ((hostingCents ?? 0) + (supportCents ?? 0)) * years;
  const largest = result ? Math.max(result.managed, result.handover, 1) : 1;
  const share = (value: number) => `${((value / largest) * 100).toFixed(2)}%`;

  return (
    <>
      <Container className="relative -mt-[clamp(150px,14vw,200px)]">
        <div className="grid grid-cols-[minmax(0,1fr)] overflow-hidden rounded-[20px] border border-border bg-background shadow-[0_40px_80px_-36px_rgb(5_47_45/0.5)] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="flex flex-col gap-5 bg-surface p-[clamp(20px,3vw,40px)]">
            <div className="flex flex-col gap-2">
              <Label htmlFor="plan-system">{copy.system}</Label>
              <Select
                id="plan-system"
                value={id}
                onChange={(event) => pick(event.target.value)}
                className="min-h-[58px] text-[17px] font-semibold"
              >
                {prices.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </Select>
            </div>
            {price.monthly ? (
              <Choice
                label={copy.billing}
                value={billing}
                onChange={setBilling}
                options={[
                  { value: "year", name: copy.billingYear },
                  { value: "month", name: copy.billingMonth },
                ]}
              />
            ) : null}
            <div className="flex flex-col gap-1">
              <Label htmlFor="plan-years">{copy.years(years)}</Label>
              <input
                id="plan-years"
                type="range"
                min={planYears.min}
                max={planYears.max}
                value={years}
                onChange={(event) => setYears(Number(event.target.value))}
                className="h-11 w-full cursor-pointer accent-primary"
              />
            </div>
            <fieldset className="flex flex-col gap-4">
              <legend className="mb-3.5 font-display text-[19px] font-bold">{copy.ownCosts}</legend>
              <NumberField
                label={copy.hosting}
                value={costs.hosting}
                onChange={(hosting) => setCosts((old) => ({ ...old, hosting }))}
                error={hostingCents === null ? copy.error : null}
              />
              <NumberField
                label={copy.support}
                value={costs.support}
                onChange={(support) => setCosts((old) => ({ ...old, support }))}
                error={supportCents === null ? copy.error : null}
              />
              <p className="text-[15px] text-ink-soft">
                {price.maintenance
                  ? copy.maintenanceNote(formatUsd(price.maintenance.year))
                  : copy.ownNote}
              </p>
            </fieldset>
          </div>
          <div className="p-[clamp(20px,3.4vw,48px)]">
            {result ? (
              <>
                <div role="status">
                  <p className="font-display text-[clamp(30px,3.6vw,46px)] leading-[1.1] font-extrabold tracking-[-0.035em] text-balance">
                    {result.difference === 0
                      ? copy.verdict.same
                      : copy.verdict[result.difference > 0 ? "managed" : "handover"](
                          formatShort(Math.abs(result.difference)),
                        )}
                  </p>
                  <p className="mt-3 text-[17px] text-ink-soft">{copy.over(years)}</p>
                </div>
                <dl className="mt-10 flex flex-col gap-7">
                  <PlanTotal
                    name={copy.managed}
                    amount={formatShort(result.managed)}
                    parts={[{ color: "bg-data-1", width: share(result.managed) }]}
                    note={copy.managedNote}
                  />
                  <PlanTotal
                    name={copy.handover}
                    amount={formatShort(result.handover)}
                    parts={[
                      { color: "bg-data-2", width: share(price.handover * 100) },
                      { color: "bg-data-2/50", width: share(own) },
                    ]}
                    note={copy.handoverNote(formatUsd(price.handover), formatShort(own))}
                  />
                </dl>
              </>
            ) : (
              <p role="status" className="text-lg text-ink-soft">
                {copy.waiting}
              </p>
            )}
            {price.id === "clinic" || price.id === "hotel" ? (
              <p className="mt-7 rounded-xl bg-notice-subtle px-4 py-3 text-[15px] text-notice">
                {copy.quotedSeparately[price.id]}
              </p>
            ) : null}
            <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-3.5">
              <Button asChild variant="accent" size="lg">
                <Link href={`/contact?product=${price.id}`}>{copy.quote}</Link>
              </Button>
              <Link
                href="/pricing"
                className="inline-flex min-h-11 items-center text-[17px] font-bold text-primary underline decoration-2 underline-offset-[5px]"
              >
                {copy.included}
              </Link>
            </div>
            <p className="mt-4 text-sm text-muted">{copy.starting}</p>
          </div>
        </div>
      </Container>
      {table ? (
        <section aria-labelledby="years-title">
          <Container className="py-[clamp(56px,8vw,112px)]">
            <h2
              id="years-title"
              className="mb-7 text-[clamp(30px,3.4vw,44px)] leading-[1.06] font-extrabold tracking-[-0.03em]"
            >
              {copy.tableTitle}
            </h2>
            <NumberTable
              labelledBy="years-title"
              columns={copy.columns}
              rows={table.map((row) => [
                copy.year(row.year),
                formatShort(row.managed),
                formatShort(row.handover),
                row.difference === 0
                  ? copy.saves.same
                  : copy.saves[row.difference > 0 ? "managed" : "handover"](
                      formatShort(Math.abs(row.difference)),
                    ),
              ])}
            />
          </Container>
        </section>
      ) : null}
    </>
  );
}

/** One plan's total as a number and a bar; both bars have the same scale. */
function PlanTotal({
  name,
  amount,
  parts,
  note,
}: {
  name: string;
  amount: string;
  parts: { color: string; width: string }[];
  note: string;
}) {
  return (
    <div>
      <dt className="text-lg font-semibold">{name}</dt>
      <dd>
        <BigAmount max="clamp(28px, 3vw, 40px)">{amount}</BigAmount>
        <span
          aria-hidden="true"
          className="mt-2 flex h-6 gap-0.5 border-l border-border-strong [&>span:last-child]:rounded-r"
        >
          {parts.map((part) => (
            <span
              key={part.color}
              className={`${part.color} transition-[width] duration-200 ease-out-soft`}
              style={{ width: part.width }}
            />
          ))}
        </span>
        <span className="mt-2 block text-[15px] text-ink-soft">{note}</span>
      </dd>
    </div>
  );
}
