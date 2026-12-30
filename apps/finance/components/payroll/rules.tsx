// Taxes and social security on the page with the rules of payroll (FIN-51).
import { Input } from "@corex/ui/components/input";
import { buttonVariants } from "@corex/ui/components/button";
import Link from "next/link";
import { startCountryPay } from "@/app/(app)/payroll/rule-actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD, CardHead } from "@/components/card";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { Sources } from "@/components/taxes/country";
import { COUNTRY_STARTS } from "@/content/countries";
import { countries } from "@/lib/countries";
import { type Rule, type RuleVersion, type Step, rateShort, versionOn } from "@/lib/pay-rules";
import type { Show } from "@/lib/show";
import { words } from "@/words";

const W = words.payroll;

/** "5% from L$70,000 to L$200,000", one line for each step. */
export function StepLines({
  steps,
  currency,
  show,
}: {
  steps: readonly Step[];
  currency: string;
  show: Show;
}) {
  return (
    <ul className="tabular-nums">
      {steps.map((s, i) => {
        const next = steps[i + 1];
        const percent = show.figure(s.percent);
        const to = next ? show.money(next.from, currency) : "";
        return (
          <li key={s.from}>
            {next
              ? s.from === 0 && s.percent === 0
                ? W.stepNone(to)
                : W.stepBetween(percent, show.money(s.from, currency), to)
              : s.from === 0
                ? W.stepAll(percent)
                : W.stepAbove(percent, show.money(s.from, currency))}
          </li>
        );
      })}
    </ul>
  );
}

/** One rate in words. */
export function RateText({ v, show }: { v: RuleVersion; show: Show }) {
  return v.steps ? (
    <StepLines steps={v.steps} currency={v.currency} show={show} />
  ) : (
    <>
      {rateShort(v, show)}
      {v.ceiling_minor === null
        ? null
        : `, ${W.ruleCeilingShort(show.money(v.ceiling_minor, v.currency))}`}
    </>
  );
}

export function RulesCard({
  rules,
  month,
  change,
  show,
}: {
  rules: Rule[];
  /** The first day of this month: which rate counts now. */
  month: string;
  change: boolean;
  show: Show;
}) {
  return (
    <TableScroll
      label={W.rules}
      head={
        <CardHead id="rules" title={W.rules} line>
          {change ? (
            <Link
              href="/payroll/rules/new"
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              {W.ruleAdd}
            </Link>
          ) : null}
          <p className="w-full text-[15px] text-muted">{W.rulesNote}</p>
        </CardHead>
      }
    >
      {rules.length === 0 ? (
        <p className="px-4 py-5 text-muted sm:px-6">{W.noRules}</p>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>{W.rule}</Th>
              <Th>{W.ruleKind}</Th>
              <Th className="@max-2xl:hidden">{W.ruleAuthority}</Th>
            </tr>
          </thead>
          <tbody>
            {rules.map((r) => {
              const v = versionOn(r, month);
              return (
                <tr key={r.id}>
                  <Td className="py-1 align-top">
                    <Link
                      href={`/payroll/rules/${r.id}`}
                      className="mr-2 inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline underline-offset-[3px] hover:decoration-2"
                    >
                      {r.name}
                    </Link>
                    {r.active ? null : <State look="quiet">{W.notUsed}</State>}
                  </Td>
                  <Td className="py-3.5 align-top">
                    {v ? <RateText v={v} show={show} /> : null}
                    {v && v.valid_from > month ? (
                      <span className="block text-sm text-muted">
                        {W.ruleSince(show.month(v.valid_from))}
                      </span>
                    ) : null}
                  </Td>
                  <Td className="py-3.5 align-top @max-2xl:hidden">
                    {r.authority}
                    {v?.due_day ? (
                      <span className="block text-sm text-muted">{W.ruleDueBy(v.due_day)}</span>
                    ) : null}
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </TableScroll>
  );
}

/** What Corex found for salaries in this country. Nothing counts before somebody said yes (FIN-25). */
export function CountryPayForm({
  country,
  from,
  show,
}: {
  country: string;
  /** The first month offered. */
  from: string;
  show: Show;
}) {
  const start = COUNTRY_STARTS[country];
  if (!start || start.pay.length === 0) return null;
  const title = W.countryTitle(countries().find((c) => c.code === country)?.name ?? country);
  return (
    <ActionForm
      action={startCountryPay}
      resetOnSuccess={false}
      aria-label={title}
      className={`${CARD} max-w-3xl p-4 sm:p-6`}
    >
      <div>
        <h2 className="font-display text-[19px] font-bold">{title}</h2>
        <p className="mt-1 text-muted">{W.countryAbout(show.day(start.checked))}</p>
        <p className="mt-2 font-semibold">{W.countryWarn}</p>
      </div>
      <ul className="divide-y divide-border border-y border-border">
        {start.pay.map((r, i) => (
          <li key={r.name} className="py-3">
            <input type="hidden" name={`id_${i}`} value={crypto.randomUUID()} />
            <label className="flex min-h-11 items-center gap-3 font-semibold">
              <input
                type="checkbox"
                name={`use_${i}`}
                defaultChecked
                className="size-5 accent-primary"
              />
              {W.countryUse(r.name)}
            </label>
            <div className="pl-8">
              {r.steps ? (
                <StepLines steps={r.steps} currency={r.currency} show={show} />
              ) : (
                <p>{W.ruleShort(show.figure(r.employee), show.figure(r.employer))}</p>
              )}
              {r.due_day ? <p className="text-muted">{W.ruleDueBy(r.due_day)}</p> : null}
              <Sources sources={r.sources} />
            </div>
          </li>
        ))}
      </ul>
      <ul className="list-disc space-y-1.5 pl-5 text-[15px]">
        {start.payWatch.map((text) => (
          <li key={text}>{text}</li>
        ))}
      </ul>
      <div className="max-w-xs">
        <FormField name="from" label={W.countryFrom} required>
          <Input type="month" defaultValue={from} />
        </FormField>
      </div>
      <label className="flex min-h-11 items-center gap-3">
        <input type="checkbox" name="sure" value="yes" className="size-5 shrink-0 accent-primary" />
        {W.countrySure}
      </label>
      <div>
        <SubmitButton variant="accent">{W.countrySave}</SubmitButton>
      </div>
    </ActionForm>
  );
}
