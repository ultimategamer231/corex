import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionForm, ConfirmAction, FormField, SubmitButton } from "@/components/action-form";
import { Card, CardHead } from "@/components/card";
import { options } from "@/components/money/options";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PayeeCard } from "@/components/paying/payee";
import { GiveLoan } from "@/components/payroll/loan-forms";
import { LoanTable } from "@/components/payroll/loan-table";
import { RulesFor, SoFar } from "@/components/payroll/rules-for";
import { DialogForm } from "@/components/settings/dialog-form";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { forInput } from "@/lib/amounts";
import { getBusiness, getShow } from "@/lib/business";
import { employeeExtras } from "@/lib/employee-extras";
import { loadFormBasics, loadPlaces } from "@/lib/money-forms";
import { pageFrom, pageOf } from "@/lib/pages";
import { loadRules } from "@/lib/pay-rules";
import { partValue, payCurrencies } from "@/lib/payroll";
import { pageHref } from "@/lib/read-page";
import { loadCurrencies } from "@/lib/sale-form";
import { requirePayroll } from "@/lib/payroll-access";
import { words } from "@/words";
import { assignComponent, unassignComponent, updateEmployee } from "../../actions";
import { EmployeeFacts, EmployeeFields } from "../../employee-fields";

const W = words.payroll;
export const metadata: Metadata = { title: W.employee };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ page?: string }> };

export default async function EmployeePage({ params, searchParams }: Props) {
  const { supabase, member, change } = await requirePayroll({ single: true });
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const page = pageFrom((await searchParams).page);
  const employee = await supabase
    .from("employees")
    .select("*")
    .eq("id", id)
    .maybeSingle()
    .then(rows);
  if (!employee) notFound();
  const [
    business,
    show,
    used,
    given,
    parts,
    rules,
    not,
    openings,
    loans,
    places,
    basics,
    runs,
    extras,
  ] = await Promise.all([
    getBusiness(),
    getShow(),
    loadCurrencies(),
    supabase
      .from("employee_components")
      .select("pay_component_id, value, pay_components(name, kind, calc, default_value, active)")
      .eq("employee_id", id)
      .order("pay_component_id")
      .limit(1000)
      .then(rows),
    supabase
      .from("pay_components")
      .select("id, name, kind, calc, active")
      .order("name")
      .order("id")
      .limit(1000)
      .then(rows),
    loadRules(supabase),
    supabase
      .from("pay_rule_exceptions")
      .select("rule_id")
      .eq("employee_id", id)
      .limit(200)
      .then(rows),
    supabase
      .from("pay_openings")
      .select("rule_id, year_start, pay_minor, tax_minor")
      .eq("employee_id", id)
      .order("year_start", { ascending: false })
      .limit(200)
      .then(rows),
    supabase
      .from("staff_loans")
      .select("id, kind, given_on, currency, amount_minor, back_minor, monthly_minor, status")
      .eq("employee_id", id)
      .order("status", { ascending: false })
      .order("given_on", { ascending: false })
      .order("id")
      .limit(10)
      .then(rows),
    change ? loadPlaces(supabase, false) : [],
    loadFormBasics(),
    supabase
      .from("payroll_runs")
      .select("period_month")
      .neq("status", "draft")
      .order("period_month")
      .limit(1)
      .then(rows),
    employeeExtras(supabase, member.roles, employee),
  ]);
  const has = new Set(given.map((a) => a.pay_component_id));
  const free = parts.filter((c) => c.active && !has.has(c.id));
  const currencies = [
    ...new Set([...payCurrencies(used, business.main_currency), employee.currency]),
  ];
  const active = employee.status === "active";
  const name = `${employee.first_name} ${employee.last_name}`;
  const exempt = new Set(not.map((n) => n.rule_id));
  const inUse = rules.filter((r) => r.active);
  return (
    <>
      <PageHeader
        title={`${employee.first_name} ${employee.last_name}`}
        description={employee.employee_number}
        back={{ href: "/payroll/employees", label: W.employees }}
        sign={<State look={active ? "done" : "quiet"}>{active ? W.active : W.inactive}</State>}
      />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Card className="p-4 sm:p-6" aria-labelledby="details">
          <h2 id="details" className="mb-4 font-display text-[19px] font-bold">
            {W.details}
          </h2>
          {change ? (
            <ActionForm action={updateEmployee} resetOnSuccess={false} aria-label={W.details}>
              <input type="hidden" name="id" value={id} />
              <EmployeeFields
                e={{
                  ...employee,
                  month_hours:
                    employee.month_hours === null ? null : show.figure(employee.month_hours),
                  base_salary: forInput(
                    Number(employee.base_salary_minor),
                    employee.currency,
                    business.country,
                  ),
                }}
                currencies={currencies}
                extras={extras}
              />
              <FormField name="status" label={W.works} required>
                <Select defaultValue={employee.status}>
                  <option value="active">{W.worksStates.active}</option>
                  <option value="inactive">{W.worksStates.inactive}</option>
                </Select>
              </FormField>
              <div>
                <SubmitButton>{W.save}</SubmitButton>
              </div>
            </ActionForm>
          ) : (
            <EmployeeFacts e={employee} show={show} />
          )}
        </Card>
        <div className="flex min-w-0 flex-col gap-5">
          <PayeeCard who={{ employee: id }} name={`${employee.first_name} ${employee.last_name}`} />
          <TableScroll
            label={W.parts}
            head={
              <CardHead id="parts" title={W.employeeParts} line>
                {change && free.length > 0 ? (
                  <DialogForm
                    action={assignComponent}
                    button={W.addPart}
                    small
                    title={W.employeeParts}
                  >
                    <input type="hidden" name="employee_id" value={id} />
                    <FormField name="pay_component_id" label={W.part} required>
                      <Select defaultValue="">
                        <option value="">{W.errors.choose}</option>
                        {options(
                          free.map((c) => ({
                            ...c,
                            group: W.kindsLong[c.kind as keyof typeof W.kindsLong],
                          })),
                        )}
                      </Select>
                    </FormField>
                    <FormField name="value" label={W.own} hint={W.ownHint}>
                      <Input inputMode="decimal" autoComplete="off" />
                    </FormField>
                  </DialogForm>
                ) : null}
              </CardHead>
            }
            foot={
              <Pages
                label={W.parts}
                page={page}
                total={given.length}
                hrefFor={pageHref(`/payroll/employees/${id}`, {})}
              />
            }
          >
            {given.length === 0 ? (
              <p className="px-4 py-5 text-muted sm:px-6">{W.employeeNoParts}</p>
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>{W.part}</Th>
                    <Th numeric>{W.amount}</Th>
                    {change ? (
                      <Th>
                        <span className="sr-only">{W.remove}</span>
                      </Th>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {pageOf(given, page).map((a) => {
                    const c = a.pay_components;
                    return (
                      <tr key={a.pay_component_id}>
                        <Td>
                          <span className="font-semibold">{c.name}</span>
                          <span className="block text-sm text-muted">
                            {W.kinds[c.kind as keyof typeof W.kinds]}
                            {c.active ? null : `, ${W.notUsed}`}
                          </span>
                        </Td>
                        <Td numeric>
                          {partValue(c.calc, a.value ?? c.default_value, employee.currency, show)}
                          {a.value === null ? (
                            <span className="block text-sm text-muted">{W.isUsual}</span>
                          ) : null}
                        </Td>
                        {change ? (
                          <Td className="text-right">
                            <ConfirmAction
                              action={unassignComponent}
                              fields={{ employee_id: id, pay_component_id: a.pay_component_id }}
                              triggerLabel={
                                <>
                                  {W.remove}
                                  <span className="sr-only">: {c.name}</span>
                                </>
                              }
                              title={W.removeAsk(c.name)}
                              description={W.removeAbout}
                              confirmLabel={W.remove}
                            />
                          </Td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            )}
          </TableScroll>
          {inUse.length > 0 ? (
            <RulesFor
              employee={id}
              rules={inUse.map((r) => ({ id: r.id, name: r.name, counts: !exempt.has(r.id) }))}
              change={change}
            />
          ) : null}
          <SoFar
            employee={id}
            rules={inUse}
            first={runs[0]?.period_month ?? null}
            openings={openings}
            today={basics.today}
            country={business.country}
            change={change}
            show={show}
          />
          {loans.length > 0 || (change && active) ? (
            <LoanTable
              label={W.advances}
              loans={loans}
              show={show}
              head={
                <CardHead id="advances" title={W.advances} line>
                  {change && active ? (
                    <GiveLoan
                      who={id}
                      people={[{ id, name, currency: employee.currency }]}
                      places={places}
                      main={basics.main}
                      today={basics.today}
                    />
                  ) : null}
                </CardHead>
              }
            />
          ) : null}
        </div>
      </div>
    </>
  );
}
