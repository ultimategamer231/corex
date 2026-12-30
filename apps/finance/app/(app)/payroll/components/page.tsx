import { rows } from "@corex/product/queries";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import { FormField } from "@/components/action-form";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PartNote } from "@/components/part-note";
import { PayrollTabs } from "@/components/payroll/tabs";
import { DialogForm } from "@/components/settings/dialog-form";
import { CountryPayForm, RulesCard } from "@/components/payroll/rules";
import { PartTicks } from "@/components/payroll/part-ticks";
import { CardHead } from "@/components/card";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getBusiness, getShow } from "@/lib/business";
import { getSettings } from "@/lib/org";
import { loadRules } from "@/lib/pay-rules";
import { todayIso } from "@corex/product/format";
import { pageFrom, pageOf } from "@/lib/pages";
import { partInput, partNote, partValue } from "@/lib/payroll";
import { pageHref } from "@/lib/read-page";
import { requirePayroll } from "@/lib/payroll-access";
import { words } from "@/words";
import { createComponent, updateComponent } from "../actions";

const W = words.payroll;
export const metadata: Metadata = { title: W.rulesTitle };

type Props = { searchParams: Promise<{ page?: string }> };

/** Taxes, allowances and deductions. None are built in: every business sets its own (FIN-06). */
export default async function PartsPage({ searchParams }: Props) {
  const access = await requirePayroll();
  const { supabase, change, only } = access;
  const [business, show, params, rules, settings] = await Promise.all([
    getBusiness(),
    getShow(),
    searchParams,
    loadRules(supabase),
    getSettings(),
  ]);
  const month = `${todayIso(settings.timezone).slice(0, 7)}-01`;
  const page = pageFrom(params.page);
  const { main_currency: main, country } = business;
  const parts = await supabase
    .from("pay_components")
    .select(
      "id, name, kind, calc, default_value, active, taxable, in_shares, before_tax, handed_over",
    )
    .order("kind")
    .order("name")
    .order("id")
    .limit(1000)
    .then(rows);
  const add = change ? (
    <DialogForm action={createComponent} button={W.addPart} small title={W.addPart}>
      <FormField name="name" label={W.part} hint={W.partHint} required>
        <Input maxLength={80} />
      </FormField>
      <PartTicks />
      <FormField name="calc" label={W.calc} required>
        <Select defaultValue="">
          <option value="">{W.errors.calc}</option>
          <option value="fixed">{W.calcs.fixed}</option>
          <option value="percent_of_base">{W.calcs.percent_of_base}</option>
        </Select>
      </FormField>
      <FormField name="default_value" label={W.value} required>
        <Input inputMode="decimal" autoComplete="off" />
      </FormField>
      <label className="flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          name="assign_all"
          value="yes"
          className="size-5 shrink-0 accent-primary"
        />
        {W.forAll}
      </label>
    </DialogForm>
  ) : null;
  return (
    <>
      <PageHeader title={W.rulesTitle} description={W.rulesAbout} />
      <PayrollTabs here="/payroll/components" access={access} />
      {only ? <PartNote part="payroll" /> : null}
      <div className="flex flex-col gap-6">
        {rules.length === 0 && change ? (
          <CountryPayForm country={country} from={`${month.slice(0, 4)}-01`} show={show} />
        ) : null}
        <RulesCard rules={rules} month={month} change={change} show={show} />
        <TableScroll
          label={W.parts}
          head={
            <CardHead id="parts" title={W.parts} line>
              {add}
              <p className="w-full text-[15px] text-muted">{W.partsAbout}</p>
            </CardHead>
          }
          foot={
            parts.length === 0 ? null : (
              <Pages
                label={W.parts}
                page={page}
                total={parts.length}
                hrefFor={pageHref("/payroll/components", {})}
              />
            )
          }
        >
          {parts.length === 0 ? (
            <p className="px-4 py-5 text-muted sm:px-6">{W.noPartsAbout}</p>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>{W.part}</Th>
                  <Th className="@max-xl:hidden">{W.kind}</Th>
                  <Th>{W.usual}</Th>
                  {change ? (
                    <Th>
                      <span className="sr-only">{W.change}</span>
                    </Th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {pageOf(parts, page).map((c) => {
                  const kind = c.kind as keyof typeof W.kinds;
                  return (
                    <tr key={c.id}>
                      <Td className="font-semibold">
                        <span className="mr-2">{c.name}</span>
                        {c.active ? null : <State look="quiet">{W.notUsed}</State>}
                        <span className="block text-sm font-normal text-muted @xl:hidden">
                          {W.kinds[kind]}
                        </span>
                      </Td>
                      <Td className="@max-xl:hidden">
                        {W.kinds[kind]}
                        <span className="block text-sm text-muted">{partNote(c)}</span>
                      </Td>
                      <Td>{partValue(c.calc, c.default_value, main, show)}</Td>
                      {change ? (
                        <Td className="text-right">
                          <DialogForm
                            action={updateComponent}
                            button={W.change}
                            small
                            title={W.changePart(c.name)}
                          >
                            <input type="hidden" name="id" value={c.id} />
                            <input type="hidden" name="calc" value={c.calc} />
                            <FormField name="default_value" label={W.value} required>
                              <Input
                                inputMode="decimal"
                                autoComplete="off"
                                defaultValue={partInput(c.calc, c.default_value, main, country)}
                              />
                            </FormField>
                            <PartTicks kind={kind} part={c} />
                            <FormField name="active" label={W.use} required>
                              <Select defaultValue={c.active ? "true" : "false"}>
                                <option value="true">{W.yes}</option>
                                <option value="false">{W.no}</option>
                              </Select>
                            </FormField>
                          </DialogForm>
                        </Td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </TableScroll>
      </div>
    </>
  );
}
