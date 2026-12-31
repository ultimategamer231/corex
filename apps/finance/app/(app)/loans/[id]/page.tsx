import { todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Textarea } from "@corex/ui/components/textarea";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cancelLoanPayment, undoLoan, waiveLoan } from "@/app/(app)/loans/actions";
import { ConfirmAction, FormField } from "@/components/action-form";
import { CardHead } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { WriteLink } from "@/components/reads";
import { SideCard } from "@/components/selling/side";
import { DialogForm } from "@/components/settings/dialog-form";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getShow } from "@/lib/business";
import { loanState } from "@/lib/loans";
import { getSettings } from "@/lib/org";
import { pageFrom } from "@/lib/pages";
import { requirePartPage } from "@/lib/part-page";
import { pageHref, readPage } from "@/lib/read-page";
import { words } from "@/words";

const W = words.loans;
const F = W.facts;
export const metadata: Metadata = { title: W.title };
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string; paid?: string; done?: string }>;
};
const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline underline-offset-[3px] hover:decoration-2";
const DONE: Record<string, string> = { saved: W.saved, changed: W.changed, paid: W.paid };

/** One loan: what is still to pay, what was paid, and what of it was interest (FIN-56). */
export default async function LoanPage({ params, searchParams }: Props) {
  const { supabase, office } = await requirePartPage("loans");
  const [{ id }, query, show, settings] = await Promise.all([
    params,
    searchParams,
    getShow(),
    getSettings(),
  ]);
  if (!isUuid(id)) notFound();
  const loan = await supabase.from("loan_list").select("*").eq("id", id).maybeSingle().then(rows);
  if (!loan) notFound();
  const [steps, paid] = await Promise.all([
    readPage(pageFrom(query.page), (from, to) =>
      supabase
        .from("loan_steps")
        .select("id, n, due_on, part_minor, interest_minor, paid_part, paid_interest", {
          count: "exact",
        })
        .eq("loan_id", id)
        .eq("state", "waiting")
        .order("n")
        .range(from, to),
    ),
    readPage(pageFrom(query.paid), (from, to) =>
      supabase
        .from("loan_payments")
        .select("id, paid_on, part_minor, interest_minor, left_minor", { count: "exact" })
        .eq("loan_id", id)
        .eq("status", "posted")
        .order("paid_on", { ascending: false })
        .order("revision", { ascending: false })
        .range(from, to),
    ),
  ]);
  const today = todayIso(settings.timezone);
  const currency = loan.currency ?? "";
  const money = (minor: number | null) => show.money(minor, currency);
  const sign = loanState(loan, today);
  const running = loan.state === "running";
  const facts: [string, string | null | undefined][] = [
    [loan.got === "books" ? F.listed : F.borrowed, money(loan.amount_minor)],
    [loan.got === "books" ? W.dayBooks : W.day_, show.day(loan.got_on ?? "")],
    [W.lender, loan.contact_name],
    [F.percent, `${show.figure(Number(loan.percent))}%`],
    [F.way, W.ways[loan.way as keyof typeof W.ways]],
    [F.interest, money(loan.interest_paid)],
    [F.toCome, running && loan.interest_left ? money(loan.interest_left) : null],
    [F.last, running && loan.last_on ? show.day(loan.last_on) : null],
    [W.note, loan.note],
  ];
  return (
    <>
      <PageHeader
        title={loan.name ?? ""}
        back={{ href: "/loans", label: W.title }}
        sign={<State look={sign.look}>{sign.label}</State>}
        actions={
          office && running ? (
            <>
              <WriteLink
                href={`/loans/${id}/pay`}
                className={buttonVariants({ variant: "accent" })}
              >
                {W.pay}
              </WriteLink>
              <WriteLink
                href={`/loans/${id}/change`}
                className={buttonVariants({ variant: "secondary" })}
              >
                {W.change}
              </WriteLink>
            </>
          ) : null
        }
      />
      {query.done && DONE[query.done] && loan.state !== "void" ? (
        <Alert tone="success" className="mb-5">
          {DONE[query.done]}
        </Alert>
      ) : null}
      {loan.reason ? (
        <Alert tone="info" className="mb-5">
          {loan.ended_on ? W.because(show.day(loan.ended_on), loan.reason) : loan.reason}
        </Alert>
      ) : null}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <TableScroll
            label={W.steps}
            head={<CardHead id="steps" title={W.steps} line={steps.list.length === 0} />}
            foot={
              <Pages
                label={W.steps}
                page={steps.page}
                total={steps.total}
                hrefFor={pageHref(`/loans/${id}`, { paid: query.paid })}
              />
            }
          >
            {steps.list.length === 0 ? (
              <p className="px-4 py-5 text-muted sm:px-6">{W.noSteps}</p>
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>{W.due}</Th>
                    <Th numeric className="@max-md:hidden">
                      {W.part}
                    </Th>
                    <Th numeric className="@max-md:hidden">
                      {W.interest}
                    </Th>
                    <Th numeric>{W.payment}</Th>
                  </tr>
                </thead>
                <tbody>
                  {steps.list.map((s) => {
                    const part = s.paid_part + s.paid_interest;
                    return (
                      <tr key={s.id}>
                        <Td className="whitespace-nowrap">
                          {show.day(s.due_on)}
                          {s.due_on < today ? (
                            <State look="wrong" className="ml-2.5">
                              {W.states.late}
                            </State>
                          ) : null}
                          {part > 0 ? (
                            <span className="block text-sm text-muted">
                              {W.paidPart(money(part))}
                            </span>
                          ) : null}
                        </Td>
                        <Td numeric className="@max-md:hidden">
                          {show.amount(s.part_minor, currency)}
                        </Td>
                        <Td numeric className="@max-md:hidden">
                          {show.amount(s.interest_minor, currency)}
                        </Td>
                        <Td numeric className="font-semibold">
                          {money(s.part_minor + s.interest_minor)}
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            )}
          </TableScroll>
          <TableScroll
            label={W.payments_}
            head={<CardHead id="paid" title={W.payments_} line={paid.list.length === 0} />}
            foot={
              <Pages
                label={W.payments_}
                page={paid.page}
                total={paid.total}
                hrefFor={pageHref(`/loans/${id}`, { page: query.page }, { name: "paid" })}
              />
            }
          >
            {paid.list.length === 0 ? (
              <p className="px-4 py-5 text-muted sm:px-6">{W.noPayments}</p>
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>{W.day_}</Th>
                    <Th numeric>{W.part}</Th>
                    <Th numeric>{W.interest}</Th>
                    <Th numeric className="@max-xl:hidden">
                      {W.after}
                    </Th>
                    {office ? (
                      <Th>
                        <span className="sr-only">{W.cancelPay}</span>
                      </Th>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {paid.list.map((p) => (
                    <tr key={p.id}>
                      <Td className="py-1">
                        <Link
                          className={`${link} whitespace-nowrap`}
                          href={`/transactions/${p.id}`}
                        >
                          {show.day(p.paid_on)}
                        </Link>
                      </Td>
                      <Td numeric>{show.amount(p.part_minor, currency)}</Td>
                      <Td numeric>{show.amount(p.interest_minor, currency)}</Td>
                      <Td numeric className="@max-xl:hidden">
                        {show.amount(p.left_minor, currency)}
                      </Td>
                      {office ? (
                        <Td className="py-1 text-right">
                          <ConfirmAction
                            action={cancelLoanPayment}
                            fields={{ id: p.id }}
                            triggerLabel={
                              <>
                                {W.cancelPay}
                                <span className="sr-only">
                                  {W.cancelPayOf(show.day(p.paid_on))}
                                </span>
                              </>
                            }
                            triggerVariant="ghost"
                            title={W.cancelPayAsk}
                            description={W.cancelPayAbout}
                            confirmLabel={W.cancelPay}
                            reasonLabel={W.why}
                          />
                        </Td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </TableScroll>
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <SideCard title={W.left}>
            <p className="font-display text-[28px] leading-tight font-bold tabular-nums">
              {money(running ? loan.left_minor : 0)}
            </p>
            <dl className="mt-3 grid gap-y-2.5 border-t border-border pt-3">
              {facts.map(([label, value]) =>
                value ? (
                  <div key={label} className="flex justify-between gap-4">
                    <dt className="shrink-0 text-muted">{label}</dt>
                    <dd className="min-w-0 text-right break-words">{value}</dd>
                  </div>
                ) : null,
              )}
            </dl>
            {loan.got === "money" ? (
              <Link className={`${link} mt-2`} href={`/transactions/${id}`}>
                {W.openMoney}
              </Link>
            ) : null}
          </SideCard>
          {office && (running || loan.state === "waived") ? (
            <SideCard title={words.menu.more}>
              <div className="flex flex-wrap gap-2.5">
                {running ? (
                  <DialogForm
                    action={waiveLoan}
                    button={W.waive}
                    small
                    title={W.waive}
                    about={W.waiveAbout(money(loan.left_minor))}
                    save={W.waive}
                  >
                    <input type="hidden" name="id" value={id} />
                    <FormField name="day" label={W.waiveOn} required>
                      <Input
                        type="date"
                        defaultValue={today}
                        min={loan.got_on ?? undefined}
                        max={today}
                      />
                    </FormField>
                    <FormField name="reason" label={W.why} required>
                      <Textarea rows={2} maxLength={500} />
                    </FormField>
                  </DialogForm>
                ) : null}
                {loan.state === "waived" || paid.total === 0 ? (
                  <ConfirmAction
                    action={undoLoan}
                    fields={{ id }}
                    triggerLabel={running ? W.undo : W.undoWaive}
                    triggerVariant="secondary"
                    title={running ? W.undoAsk : W.undoWaiveAsk}
                    description={running ? W.undoAbout : W.undoWaiveAbout}
                    confirmLabel={running ? W.undo : W.undoWaive}
                    reasonLabel={W.why}
                  />
                ) : null}
              </div>
            </SideCard>
          ) : null}
        </div>
      </div>
    </>
  );
}
