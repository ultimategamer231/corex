// The parts of the page of one payroll beside its payslips (FIN-51, FIN-97, FIN-98).
import Link from "next/link";
import { recalculateRun } from "@/app/(app)/payroll/actions";
import { dropChange } from "@/app/(app)/payroll/salary-actions";
import { ConfirmAction } from "@/components/action-form";
import { CardHead } from "@/components/card";
import { RateField } from "@/components/money/rate-field";
import { DialogForm } from "@/components/settings/dialog-form";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { type Due, dueState, openOfDue, rateLine, type RunRates } from "@/lib/pay-rules";
import { rateQuestion } from "@/lib/rates";
import type { Show } from "@/lib/show";
import { words } from "@/words";
import { ChangeForm } from "./change-form";

const W = words.payroll;
const link =
  "inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline underline-offset-[3px] hover:decoration-2";

/** The rate of each currency for this month, and changing it while it is a draft (FIN-97). */
export function RunRatesCard({
  month,
  rates,
  main,
  change,
  show,
}: {
  month: string;
  rates: RunRates;
  main: string;
  change: boolean;
  show: Show;
}) {
  const list = Object.entries(rates);
  if (list.length === 0) return null;
  return (
    <section
      aria-labelledby="rates"
      className="shadow-card flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl border border-border bg-background px-4 py-4 sm:px-6"
    >
      <div className="min-w-0">
        <h2 id="rates" className="text-[15px] font-semibold">
          {W.rates}
        </h2>
        {list.map(([currency, r]) => (
          <p key={currency} className="tabular-nums">
            {rateLine(currency, main, r, show)}
          </p>
        ))}
      </div>
      {change ? (
        <DialogForm
          action={recalculateRun}
          button={W.rateChange}
          small
          title={W.rateChange}
          about={W.rateNote}
          saving={W.preparing}
        >
          <input type="hidden" name="month" value={month} />
          {list.map(([currency, r]) => {
            const { label, divides } = rateQuestion(main, currency);
            return (
              <div key={currency}>
                <input type="hidden" name={`divides_${currency}`} value={String(divides)} />
                <RateField
                  name={`rate_${currency}`}
                  label={label}
                  hint={W.ratesAbout}
                  currency={currency}
                  divides={divides}
                  value={divides === r.divides ? String(r.rate) : ""}
                />
              </div>
            );
          })}
        </DialogForm>
      ) : null}
    </section>
  );
}

/** What an approved payroll owes to the staff and to the authorities, until it is paid. */
export function RunDues({ dues, today, show }: { dues: Due[]; today: string; show: Show }) {
  if (dues.length === 0) return null;
  const net = dues.filter((d) => d.kind === "net");
  const rest = dues.filter((d) => d.kind !== "net");
  return (
    <TableScroll
      label={W.owed}
      head={
        <CardHead id="owed" title={W.owed} line>
          <p className="w-full text-[15px] text-muted">{W.owedAbout}</p>
        </CardHead>
      }
    >
      <Table>
        <thead>
          <tr>
            <Th>{W.owedTo}</Th>
            <Th className="@max-xl:hidden">{W.owedDue}</Th>
            <Th className="@max-md:hidden">{W.state}</Th>
            <Th numeric className="@max-2xl:hidden">
              {W.dueWhole}
            </Th>
            <Th numeric>{W.owedOpen}</Th>
          </tr>
        </thead>
        <tbody>
          {[...net, ...rest].map((d) => {
            const state = dueState(d, today);
            return (
              <tr key={d.id}>
                <Td className="py-1">
                  {d.kind === "net" ? (
                    <span className="inline-flex min-h-11 items-center font-semibold">
                      {W.owedStaff}
                    </span>
                  ) : (
                    <Link href={`/payroll/due/${d.id}`} className={link}>
                      {d.name}
                    </Link>
                  )}
                  <span className="block text-sm text-muted">
                    {d.kind === "net" ? W.owedNet(d.people) : d.authority}
                  </span>
                </Td>
                <Td className="@max-xl:hidden">{d.due_on ? show.day(d.due_on) : null}</Td>
                <Td className="@max-md:hidden">
                  <State look={state.look}>{state.text}</State>
                </Td>
                <Td numeric className="@max-2xl:hidden">
                  {show.money(d.amount_minor, d.currency)}
                </Td>
                <Td numeric className="font-semibold">
                  {show.money(openOfDue(d), d.currency)}
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </TableScroll>
  );
}

export type OneMonth = {
  id: string;
  kind: string;
  name: string;
  amount_minor: number;
  taxable: boolean;
  employees: { first_name: string; last_name: string; currency: string };
};

/** A bonus, days without pay or a deduction in this month only (FIN-98). */
export function OnlyThisMonth({
  month,
  list,
  people,
  change,
  show,
}: {
  month: string;
  list: OneMonth[];
  people: { id: string; name: string; currency: string }[];
  change: boolean;
  show: Show;
}) {
  if (list.length === 0 && !change) return null;
  return (
    <TableScroll
      label={W.only}
      head={
        <CardHead id="only" title={W.only} line>
          {change && people.length > 0 ? <ChangeForm month={month} people={people} /> : null}
          <p className="w-full text-[15px] text-muted">{W.onlyAbout}</p>
        </CardHead>
      }
    >
      {list.length === 0 ? (
        <p className="px-4 py-5 text-muted sm:px-6">{W.onlyNone}</p>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>{W.employee}</Th>
              <Th className="@max-md:hidden">{W.onlyKind}</Th>
              <Th numeric>{W.amount}</Th>
              {change ? (
                <Th>
                  <span className="sr-only">{W.remove}</span>
                </Th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {list.map((c) => {
              const name = `${c.employees.first_name} ${c.employees.last_name}`;
              return (
                <tr key={c.id}>
                  <Td>
                    <span className="font-semibold">{name}</span>
                    <span className="block text-sm text-muted @md:hidden">{c.name}</span>
                  </Td>
                  <Td className="@max-md:hidden">
                    {c.name}
                    <span className="block text-sm text-muted">
                      {W.onlyKinds[c.kind as keyof typeof W.onlyKinds]}
                      {c.taxable ? null : `. ${W.partNotTaxed}`}
                    </span>
                  </Td>
                  <Td numeric>{show.money(c.amount_minor, c.employees.currency)}</Td>
                  {change ? (
                    <Td className="text-right">
                      <ConfirmAction
                        action={dropChange}
                        fields={{ id: c.id, run: month }}
                        triggerLabel={
                          <>
                            {W.remove}
                            <span className="sr-only">{`: ${c.name}, ${name}`}</span>
                          </>
                        }
                        title={W.removeAsk(c.name)}
                        description={W.rateNote}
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
  );
}
