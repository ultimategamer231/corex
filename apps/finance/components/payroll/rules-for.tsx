// What the law takes from one person (FIN-51), and their year before Corex (FIN-98).
import { Input } from "@corex/ui/components/input";
import { saveSoFar, setRuleFor } from "@/app/(app)/payroll/rule-actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { Card, CardHead } from "@/components/card";
import { DialogForm } from "@/components/settings/dialog-form";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { type Rule, versionOn, yearStartOf } from "@/lib/pay-rules";
import type { Show } from "@/lib/show";
import { typed } from "@/lib/money-forms";
import { words } from "@/words";

const W = words.payroll;

export function RulesFor({
  employee,
  rules,
  change,
}: {
  employee: string;
  rules: { id: string; name: string; counts: boolean }[];
  change: boolean;
}) {
  return (
    <Card aria-labelledby="rules-for">
      <CardHead id="rules-for" title={W.ruleNotFor} line />
      {change ? (
        <ActionForm
          action={setRuleFor}
          resetOnSuccess={false}
          aria-label={W.ruleNotFor}
          className="gap-3 px-4 py-4 sm:px-6"
        >
          <p className="text-[15px] text-muted">{W.ruleNotForAbout}</p>
          <input type="hidden" name="employee" value={employee} />
          <ul>
            {rules.map((r) => (
              <li key={r.id}>
                <input type="hidden" name="rules" value={r.id} />
                <label className="flex min-h-11 items-center gap-3">
                  <input
                    type="checkbox"
                    name="counts"
                    value={r.id}
                    defaultChecked={r.counts}
                    className="size-5 shrink-0 accent-primary"
                  />
                  {r.name}
                </label>
              </li>
            ))}
          </ul>
          <div>
            <SubmitButton variant="secondary">{W.save}</SubmitButton>
          </div>
        </ActionForm>
      ) : (
        <ul className="divide-y divide-border px-4 py-1 sm:px-6">
          {rules.map((r) => (
            <li key={r.id} className="flex justify-between gap-4 py-2.5">
              {r.name}
              <span className="text-muted">{r.counts ? W.ruleCounts : W.ruleCountsNot}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Only taxes with a table for the whole year ask for this. */
export function SoFar({
  employee,
  rules,
  first,
  openings,
  today,
  country,
  change,
  show,
}: {
  employee: string;
  rules: Rule[];
  /** The first month with a payroll here: a year that began after it is whole. */
  first: string | null;
  openings: { rule_id: string; year_start: string; pay_minor: number; tax_minor: number }[];
  today: string;
  country: string;
  change: boolean;
  show: Show;
}) {
  const list = rules.flatMap((r) => {
    const v = versionOn(r, today);
    if (!v?.steps || v.period !== "year") return [];
    const year = yearStartOf(today, v.year_first_month);
    const known = openings.some((o) => o.rule_id === r.id && o.year_start === year);
    return known || !first || first > year ? [{ rule: r, v, year }] : [];
  });
  if (list.length === 0) return null;
  return (
    <TableScroll
      label={W.soFar}
      head={
        <CardHead id="so-far" title={W.soFar} line>
          <p className="w-full text-[15px] text-muted">{W.soFarAbout}</p>
        </CardHead>
      }
    >
      <Table>
        <thead>
          <tr>
            <Th>{W.soFarYear}</Th>
            <Th numeric>{W.yearPay}</Th>
            <Th numeric>{W.yearKept}</Th>
            {change ? (
              <Th>
                <span className="sr-only">{W.change}</span>
              </Th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {list.map(({ rule, v, year }) => {
            const o = openings.find((x) => x.rule_id === rule.id && x.year_start === year);
            return (
              <tr key={rule.id}>
                <Td>
                  <span className="font-semibold">{rule.name}</span>
                  <span className="block text-sm text-muted">{W.soFarFrom(show.month(year))}</span>
                </Td>
                <Td numeric>{o ? show.money(o.pay_minor, v.currency) : W.soFarNone}</Td>
                <Td numeric>{o ? show.money(o.tax_minor, v.currency) : null}</Td>
                {change ? (
                  <Td className="text-right">
                    <DialogForm
                      action={saveSoFar}
                      button={W.change}
                      named={rule.name}
                      small
                      title={W.soFar}
                      about={W.soFarAbout}
                    >
                      <input type="hidden" name="employee" value={employee} />
                      <input type="hidden" name="rule" value={rule.id} />
                      <input type="hidden" name="year" value={year} />
                      <input type="hidden" name="currency" value={v.currency} />
                      <FormField name="pay" label={W.soFarPay(v.currency)} required>
                        <Input
                          inputMode="decimal"
                          autoComplete="off"
                          defaultValue={o ? typed(Number(o.pay_minor), v.currency, country) : ""}
                        />
                      </FormField>
                      <FormField name="tax" label={W.soFarTax(v.currency)} required>
                        <Input
                          inputMode="decimal"
                          autoComplete="off"
                          defaultValue={o ? typed(Number(o.tax_minor), v.currency, country) : ""}
                        />
                      </FormField>
                    </DialogForm>
                  </Td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </Table>
    </TableScroll>
  );
}
