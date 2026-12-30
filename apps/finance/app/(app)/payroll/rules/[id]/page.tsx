import { isUuid } from "@corex/product/ids";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardHead } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { RuleForm } from "@/components/payroll/rule-form";
import { RateText } from "@/components/payroll/rules";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getBusiness, getShow } from "@/lib/business";
import { typed } from "@/lib/money-forms";
import { loadRules } from "@/lib/pay-rules";
import { monthNames } from "@/lib/payroll";
import { requirePayroll } from "@/lib/payroll-access";
import { loadCurrencies } from "@/lib/sale-form";
import { words } from "@/words";

const W = words.payroll;
export const metadata: Metadata = { title: W.rules };

/** One tax or part of the law, with every rate it had (FIN-51). */
export default async function RulePage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase, change } = await requirePayroll();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [rules, business, currencies, show] = await Promise.all([
    loadRules(supabase),
    getBusiness(),
    loadCurrencies(),
    getShow(),
  ]);
  const rule = rules.find((r) => r.id === id);
  const v = rule?.versions[0];
  if (!rule || !v) notFound();
  const { country } = business;
  const percent = (n: number) => (Number(n) === 0 ? "" : show.figure(n));
  return (
    <>
      <PageHeader
        title={rule.name}
        description={rule.authority ?? undefined}
        back={{ href: "/payroll/components", label: W.rulesTitle }}
        sign={rule.active ? null : <State look="quiet">{W.notUsed}</State>}
      />
      <div className="flex max-w-3xl flex-col gap-5">
        <TableScroll
          label={W.ruleVersions}
          head={<CardHead id="versions" title={W.ruleVersions} line />}
        >
          <Table>
            <thead>
              <tr>
                <Th>{W.ruleFrom}</Th>
                <Th>{W.ruleKind}</Th>
                <Th className="@max-xl:hidden">{W.ruleSource}</Th>
              </tr>
            </thead>
            <tbody>
              {rule.versions.map((x) => (
                <tr key={x.id}>
                  <Td className="align-top font-semibold whitespace-nowrap">
                    {show.month(x.valid_from)}
                  </Td>
                  <Td className="align-top">
                    <RateText v={x} show={show} />
                    <span className="block text-sm text-muted">
                      {x.steps ? W.rulePeriods[x.period] : W.ruleOns[x.counts_on]}
                      {x.due_day ? `. ${W.ruleDueBy(x.due_day)}` : null}
                    </span>
                  </Td>
                  <Td className="align-top text-sm @max-xl:hidden">{x.source}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableScroll>
        {change ? (
          <Card className="p-4 sm:p-6" aria-labelledby="change">
            <h2 id="change" className="mb-4 font-display text-[19px] font-bold">
              {W.ruleChange}
            </h2>
            <RuleForm
              id={id}
              known
              currencies={[...new Set([...currencies, v.currency])]}
              months={monthNames(show)}
              start={{
                name: rule.name,
                authority: rule.authority ?? "",
                kind: rule.kind,
                owed: rule.owed_key,
                active: rule.active,
                from: v.valid_from.slice(0, 7),
                currency: v.currency,
                steps: (v.steps ?? [])
                  // Nothing below the first amount: that is said by the amount itself.
                  .filter((s) => !(s.from === 0 && s.percent === 0))
                  .map((s) => ({
                    from: typed(s.from, v.currency, country),
                    percent: show.figure(s.percent),
                  })),
                period: v.period,
                way: v.way,
                first_month: v.year_first_month,
                settle: v.settle_last,
                employee: percent(v.employee_percent),
                employer: percent(v.employer_percent),
                ceiling: typed(v.ceiling_minor, v.currency, country),
                counts_on: v.counts_on,
                lowers_tax: v.lowers_tax,
                due_day: v.due_day ? String(v.due_day) : "",
                source: v.source ?? "",
              }}
            />
          </Card>
        ) : null}
      </div>
    </>
  );
}
