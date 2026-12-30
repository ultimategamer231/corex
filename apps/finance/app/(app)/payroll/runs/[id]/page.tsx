import { todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, ConfirmAction, FormField, SubmitButton } from "@/components/action-form";
import { Card } from "@/components/card";
import { options } from "@/components/money/options";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PartNote } from "@/components/part-note";
import { NothingYet } from "@/components/selling/list";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getBusiness, getShow } from "@/lib/business";
import { loadAccounts, loadCategories } from "@/lib/finance";
import { getSettings } from "@/lib/org";
import { pageFrom, pageOf } from "@/lib/pages";
import { RUN_LOOK, type RunState, runTotals, totalsByCurrency } from "@/lib/payroll";
import { RateField } from "@/components/money/rate-field";
import { rateQuestion } from "@/lib/rates";
import { pageHref } from "@/lib/read-page";
import { partState } from "@/lib/parts";
import { runHolding } from "@/lib/paying";
import { requirePayroll } from "@/lib/payroll-access";
import { MANAGER, OWNER } from "@/lib/roles";
import { memberHas } from "@/lib/session";
import { words } from "@/words";
import { approveRun, payRun, recalculateRun } from "../../actions";

const W = words.payroll;
export const metadata: Metadata = { title: W.title };

const link =
  "inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-[3px]";
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ page?: string }> };

/** One month: its payslips, then approving it, then paying it. */
export default async function PayrollRunPage({ params, searchParams }: Props) {
  const { supabase, member, change, only, pay } = await requirePayroll();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const page = pageFrom((await searchParams).page);
  const owner = memberHas(member, OWNER);
  const run = await supabase
    .from("payroll_runs")
    .select("id, period_month, status, approved_at, paid_at, money_entries(entry_date)")
    .eq("id", id)
    .maybeSingle()
    .then(rows);
  if (!run) notFound();
  const [settings, business, show, sums, slips, accounts, categories] = await Promise.all([
    getSettings(),
    getBusiness(),
    getShow(),
    runTotals(supabase, [run]),
    supabase
      .from("payslips")
      .select(
        "id, currency, gross_minor, total_allowances_minor, total_deductions_minor, net_minor, employees(first_name, last_name, employee_number)",
      )
      .eq("payroll_run_id", id)
      .order("id")
      .limit(1000)
      .then(rows),
    loadAccounts(supabase),
    loadCategories(supabase),
  ]);
  slips.sort((a, b) => a.employees.employee_number.localeCompare(b.employees.employee_number));
  const state = run.status as RunState;
  const [held, runs] =
    state === "approved"
      ? await Promise.all([
          runHolding(supabase, { payroll: id }),
          partState("paying").then((s) => s === "on" && memberHas(member, MANAGER)),
        ])
      : [null, false];
  const totals = totalsByCurrency(slips);
  const currencies = totals.filter(([, v]) => v > 0).map(([c]) => c);
  const costs = categories.filter((c) => c.type === "cost" && c.active);
  const main = business.main_currency;
  const month = show.month(run.period_month);
  const paidOn = run.money_entries[0]?.entry_date;
  // The day it happened where the business is.
  const dayOf = (at: string | null) =>
    show.day(new Date(at ?? 0).toLocaleDateString("en-CA", { timeZone: settings.timezone }));
  return (
    <>
      <PageHeader
        title={W.run(month)}
        back={{ href: "/payroll", label: W.title }}
        sign={<State look={RUN_LOOK[state]}>{W.states[state]}</State>}
        description={
          state === "paid"
            ? W.runPaid(paidOn ? show.day(paidOn) : dayOf(run.paid_at))
            : state === "approved"
              ? W.runApproved(dayOf(run.approved_at))
              : W.runDraft
        }
        actions={
          state !== "draft" || !change ? null : (
            <>
              <ActionForm
                action={recalculateRun}
                resetOnSuccess={false}
                aria-label={W.again}
                className="gap-2"
              >
                <input type="hidden" name="id" value={id} />
                <input type="hidden" name="month" value={run.period_month} />
                <SubmitButton variant="secondary" pendingLabel={W.preparing}>
                  {W.again}
                </SubmitButton>
              </ActionForm>
              {owner && slips.length > 0 ? (
                <ConfirmAction
                  action={approveRun}
                  fields={{ id, month: run.period_month }}
                  triggerLabel={W.approve}
                  triggerVariant="accent"
                  title={W.approveAsk(month)}
                  description={W.approveAbout}
                  confirmLabel={W.approve}
                  variant="primary"
                />
              ) : null}
            </>
          )
        }
      />
      {only ? <PartNote part="payroll" /> : null}
      <div className="flex flex-col gap-5">
        {!pay ? (
          <>
            <TableScroll label={W.totals}>
              <Table>
                <thead>
                  <tr>
                    <Th numeric>{W.people}</Th>
                    <Th numeric className="@max-xl:hidden">
                      {W.gross}
                    </Th>
                    <Th numeric className="@max-xl:hidden">
                      {W.taken}
                    </Th>
                    <Th numeric>{W.net}</Th>
                  </tr>
                </thead>
                <tbody>
                  {sums.of(id).map((t) => (
                    <tr key={t.currency}>
                      <Td numeric>{t.people}</Td>
                      <Td numeric className="@max-xl:hidden">
                        {show.money(t.gross_minor, t.currency)}
                      </Td>
                      <Td numeric className="@max-xl:hidden">
                        {show.money(t.deductions_minor, t.currency)}
                      </Td>
                      <Td numeric className="font-semibold">
                        {show.money(t.net_minor, t.currency)}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </TableScroll>
            <p className="text-[15px] text-muted">{W.totalsOnly}</p>
          </>
        ) : slips.length === 0 ? (
          <NothingYet title={W.nobody} about={W.noEmployeesAbout} />
        ) : (
          <TableScroll
            label={W.slips}
            foot={
              <Pages
                label={W.slips}
                page={page}
                total={slips.length}
                hrefFor={pageHref(`/payroll/runs/${id}`, {})}
              />
            }
          >
            <Table>
              <thead>
                <tr>
                  <Th>{W.employee}</Th>
                  <Th numeric className="@max-2xl:hidden">
                    {W.added}
                  </Th>
                  <Th numeric className="@max-xl:hidden">
                    {W.gross}
                  </Th>
                  <Th numeric className="@max-xl:hidden">
                    {W.taken}
                  </Th>
                  <Th numeric>{W.net}</Th>
                  {state === "draft" ? null : (
                    <Th>
                      <span className="sr-only">{W.slip}</span>
                    </Th>
                  )}
                </tr>
              </thead>
              <tbody>
                {pageOf(slips, page).map((p) => {
                  const name = `${p.employees.first_name} ${p.employees.last_name}`;
                  return (
                    <tr key={p.id}>
                      <Td>
                        <span className="font-semibold">{name}</span>
                        <span className="block text-sm text-muted">
                          {p.employees.employee_number}
                        </span>
                      </Td>
                      <Td numeric className="@max-2xl:hidden">
                        {show.money(p.total_allowances_minor, p.currency)}
                      </Td>
                      <Td numeric className="@max-xl:hidden">
                        {show.money(p.gross_minor, p.currency)}
                      </Td>
                      <Td numeric className="@max-xl:hidden">
                        {show.money(p.total_deductions_minor, p.currency)}
                      </Td>
                      <Td numeric className="font-semibold">
                        {show.money(p.net_minor, p.currency)}
                      </Td>
                      {state === "draft" ? null : (
                        <Td className="py-0 text-right">
                          <a
                            className="inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline underline-offset-[3px] hover:decoration-2"
                            href={`/payroll/payslips/${p.id}/pdf`}
                            aria-label={W.slipOf(name)}
                          >
                            {W.slip}
                          </a>
                        </Td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                {totals.map(([c, minor]) => (
                  <tr key={c}>
                    <Td>{W.total(c)}</Td>
                    <Td className="@max-2xl:hidden" />
                    <Td className="@max-xl:hidden" />
                    <Td className="@max-xl:hidden" />
                    <Td numeric>{show.money(minor, c)}</Td>
                    {state === "draft" ? null : <Td />}
                  </tr>
                ))}
              </tfoot>
            </Table>
          </TableScroll>
        )}
        {state === "draft" || !pay ? null : <p className="text-[15px] text-muted">{W.fixed}</p>}
        {state === "draft" && change && !owner ? (
          <p className="text-muted">{W.ownerApproves}</p>
        ) : null}
        {held ? (
          <Alert tone="info">
            {words.paying.payrollIn}{" "}
            <Link className={link} href={`/paying/${held.id}`}>
              {words.paying.openRun}
            </Link>
          </Alert>
        ) : state === "approved" && runs ? (
          <Card className="max-w-3xl p-4 sm:p-6">
            <Link
              href={`/paying/new?payroll=${id}`}
              className={buttonVariants({ variant: "accent" })}
            >
              {words.paying.payWithRun}
            </Link>
            <p className="mt-2 text-[15px] text-muted">{words.paying.payWithRunAbout}</p>
          </Card>
        ) : null}
        {state === "approved" && !owner && !runs && memberHas(member, MANAGER) ? (
          <p className="text-muted">{W.ownerPays}</p>
        ) : null}
        {state === "approved" && owner && !held ? (
          <Card className="max-w-3xl p-4 sm:p-6" aria-labelledby="pay">
            <h2 id="pay" className="font-display text-[19px] font-bold">
              {W.pay}
            </h2>
            <p className="mt-1 mb-4 text-[15px] text-muted">{W.payAbout}</p>
            <ActionForm action={payRun} resetOnSuccess={false} aria-label={W.pay}>
              <input type="hidden" name="id" value={id} />
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField name="date" label={W.payDate} required>
                  <Input type="date" defaultValue={todayIso(settings.timezone)} />
                </FormField>
                <FormField name="category_id" label={W.payCategory} required>
                  <Select defaultValue={costs.find((c) => c.key === "salaries")?.id ?? ""}>
                    <option value="">{W.errors.category}</option>
                    {options(costs)}
                  </Select>
                </FormField>
                {currencies.map((c) => {
                  const places = accounts.filter((a) => a.active && a.currency === c);
                  return (
                    <FormField key={c} name={`account_${c}`} label={W.payFrom(c)} required>
                      <Select defaultValue={places.length === 1 ? places[0]?.id : ""}>
                        <option value="">{W.errors.account}</option>
                        {options(places)}
                      </Select>
                    </FormField>
                  );
                })}
                {currencies
                  .filter((c) => c !== main)
                  .map((c) => {
                    const { label, divides } = rateQuestion(main, c);
                    return (
                      <div key={c}>
                        <input type="hidden" name={`divides_${c}`} value={String(divides)} />
                        <RateField
                          name={`rate_${c}`}
                          label={label}
                          currency={c}
                          divides={divides}
                        />
                      </div>
                    );
                  })}
              </div>
              <div>
                <SubmitButton variant="accent" pendingLabel={W.paying}>
                  {W.pay}
                </SubmitButton>
              </div>
            </ActionForm>
          </Card>
        ) : null}
      </div>
    </>
  );
}
