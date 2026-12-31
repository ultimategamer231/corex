import { isUuid } from "@corex/product/ids";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type * as React from "react";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { Card, CardHead } from "@/components/card";
import { PasswordField } from "@/components/closing/year";
import { RateField } from "@/components/money/rate-field";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { DialogForm } from "@/components/settings/dialog-form";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { forInput } from "@/lib/amounts";
import { getShow } from "@/lib/business";
import { momentText } from "@/lib/closing";
import { billName } from "@/lib/doc-state";
import { loadFormBasics } from "@/lib/money-forms";
import { pageFrom, pageOf } from "@/lib/pages";
import { payCompanies } from "@/lib/pay/company";
import { ITEM_LOOK, loadRun, requirePaying, RUN_LOOK, type RunItem } from "@/lib/paying";
import { rateQuestion } from "@/lib/rates";
import { pageHref } from "@/lib/read-page";
import { rows } from "@corex/product/queries";
import { loadSellingSettings } from "@/lib/selling";
import type { Show } from "@/lib/show";
import { words } from "@/words";
import { approveRun, markFailed, markPaid, returnRun, sendRun, stopRun } from "../actions";

const W = words.paying;
export const metadata: Metadata = { title: W.run };
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ page?: string }> };
const link = "font-medium text-primary underline underline-offset-[3px] hover:decoration-2";

/** One payment run: what is in it, approving it, paying it, and what happened (FIN-47 to FIN-50). */
export default async function PaymentRunPage({ params, searchParams }: Props) {
  const { supabase, member, change, office, pay } = await requirePaying();
  const { id } = await params;
  const run = isUuid(id) ? await loadRun(supabase, id) : null;
  if (!run) notFound();
  const waiting = run.state === "waiting";
  const approved = run.state === "approved";
  const [show, basics, may, { one_person: alone }, warnings, connection, { page: asked }] =
    await Promise.all([
      getShow(),
      loadFormBasics(),
      supabase.rpc("may_approve").then(rows),
      loadSellingSettings(supabase),
      waiting && office ? supabase.rpc("run_warnings", { p_id: id }).then(rows) : [],
      supabase
        .from("payment_connections")
        .select("company")
        .eq("account_id", run.account_id)
        .eq("state", "on")
        .maybeSingle()
        .then(rows),
      searchParams,
    ]);
  const number = show.count(run.number);
  const title = W.name(number);
  const total = show.money(run.total_minor, run.currency);
  const mine = run.steps.some(
    (s) => (s.step === "prepared" || s.step === "changed") && s.person_id === member.userId,
  );
  const last = (step: string) => run.steps.findLast((s) => s.step === step);
  const prepared = run.steps.findLast((s) => s.step === "prepared" || s.step === "changed");
  const file = run.steps.findLast((s) => s.step === "file" && s.revision === run.revision);
  const left = run.items.filter((i) => i.state === "open");
  const away = run.items.some((i) => i.state === "sent");
  const started = run.items.some((i) => !["open", "dropped"].includes(i.state));
  const cash = run.accounts.type === "cash";
  const company = payCompanies().find((c) => c.id === connection?.company);
  const names = new Map(run.items.map((i) => [i.line_no, i.name]));
  const notes = warnings.map((w) => {
    const text = W.warnings[w.warning as keyof typeof W.warnings];
    return text(names.get(w.line_no) ?? "", w.other ?? "");
  });
  const hidden = pay ? null : run.figures.find((f) => f.kind === "salaries");
  const page = pageFrom(asked);
  const foreign = run.currency !== basics.main;
  const rate = foreign ? rateQuestion(basics.main, run.currency) : null;
  const paidFields = (item?: RunItem) => (
    <>
      <input type="hidden" name="run" value={id} />
      {item ? <input type="hidden" name="item" value={item.id} /> : null}
      <FormField name="date" label={W.paidOn} required>
        <Input type="date" defaultValue={basics.today} max={basics.today} />
      </FormField>
      {item?.contact_id ? (
        <FormField name="amount" label={`${W.paidAmount} (${run.currency})`} required>
          <Input
            inputMode="decimal"
            autoComplete="off"
            defaultValue={forInput(item.amount_minor, run.currency, basics.country)}
          />
        </FormField>
      ) : null}
      <FormField
        name="reference"
        label={W.bankReference}
        hint={W.bankReferenceHint}
        required={!cash}
      >
        <Input maxLength={80} autoComplete="off" />
      </FormField>
      {rate ? <RateFields currency={run.currency} {...rate} /> : null}
    </>
  );
  const steps = await Promise.all(
    run.steps.map(async (s) => ({ ...s, when: await momentText(s.at, show) })),
  );

  return (
    <>
      <PageHeader
        title={title}
        back={{ href: "/paying", label: W.title }}
        sign={<State look={RUN_LOOK[run.state]}>{W.states[run.state]}</State>}
        description={[
          total,
          `${W.from} ${run.accounts.name}`,
          show.day(run.pay_on),
          prepared?.person ? `${W.preparedBy} ${prepared.person}` : "",
          approved || run.state === "done"
            ? run.approved_alone
              ? W.alone
              : `${W.approvedBy} ${last("approved")?.person ?? ""}`
            : "",
        ]
          .filter(Boolean)
          .join(". ")}
        actions={
          office && ["waiting", "returned", "approved"].includes(run.state) ? (
            <>
              {change && !started ? (
                <Link
                  href={`/paying/${id}/change`}
                  className={buttonVariants({ variant: "secondary" })}
                >
                  {W.edit}
                </Link>
              ) : null}
              {away ? null : (
                <DialogForm
                  action={stopRun}
                  button={W.stop}
                  title={W.stopTitle}
                  about={file ? `${W.fileOut} ${W.stopAbout}` : W.stopAbout}
                  save={W.stop}
                  saving={words.buttons.working}
                >
                  <WhyFields id={id} label={W.why} />
                </DialogForm>
              )}
            </>
          ) : null
        }
      />
      <div className="flex flex-col gap-5">
        {run.note ? <p className="max-w-3xl text-[17px] break-words">{run.note}</p> : null}
        {run.state === "returned" ? (
          <Alert tone="warning">
            <p className="font-bold">{W.states.returned}</p>
            {last("returned")?.note}
          </Alert>
        ) : null}
        {notes.length > 0 ? (
          <Alert tone="warning">
            <p className="font-bold">{W.look}</p>
            <ul className="list-disc pl-5">
              {notes.slice(0, 10).map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
            {notes.length > 10 ? <p className="mt-1">{W.warnMore(notes.length - 10)}</p> : null}
          </Alert>
        ) : null}

        {waiting && office ? (
          !may ? (
            <p className="text-muted">{W.wait}</p>
          ) : mine && !alone ? (
            <Alert tone="info">{W.own}</Alert>
          ) : (
            <div className="flex flex-wrap gap-2.5">
              <DialogForm
                action={approveRun}
                button={W.approve}
                look="accent"
                title={W.approveTitle(number, total)}
                about={mine ? W.ownAlone : W.approveAbout}
                save={W.approve}
                saving={W.approving}
              >
                <input type="hidden" name="id" value={id} />
                <input type="hidden" name="revision" value={run.revision} />
                <PasswordField />
              </DialogForm>
              <SendBack id={id} />
            </div>
          )
        ) : null}

        {approved && office ? (
          <Card className="max-w-3xl p-4 sm:p-6" aria-labelledby="pay-it">
            <h2 id="pay-it" className="font-display text-[19px] font-bold">
              {W.payTitle}
            </h2>
            <p className="mt-1 text-muted">
              {cash ? W.payCash : company ? W.sendAbout : W.payFile}
            </p>
            {file ? (
              <Alert tone="warning" className="mt-4">
                {W.fileBefore(file.person ?? "", await momentText(file.at, show))}
              </Alert>
            ) : null}
            <div className="mt-4 flex flex-wrap items-start gap-2.5">
              {cash || away ? null : (
                // A file, not a page: the browser downloads it.
                <a
                  href={`/paying/${id}/file`}
                  className={buttonVariants({ variant: file || company ? "secondary" : "accent" })}
                >
                  {file ? W.fileAgain : W.file}
                </a>
              )}
              {company && !file ? (
                away ? (
                  <ActionForm action={sendRun} resetOnSuccess={false} aria-label={W.ask}>
                    <SendFields id={id} today={basics.today} />
                    <SubmitButton pendingLabel={W.asking}>{W.ask}</SubmitButton>
                  </ActionForm>
                ) : (
                  <DialogForm
                    action={sendRun}
                    button={W.send(company.name)}
                    look="accent"
                    title={W.sendTitle(total)}
                    about={W.sendAbout}
                    save={W.send(company.name)}
                    saving={W.sending}
                  >
                    <SendFields id={id} today={basics.today} />
                    {rate ? <RateFields currency={run.currency} {...rate} /> : null}
                  </DialogForm>
                )
              ) : null}
              {!started && may ? <SendBack id={id} /> : null}
            </div>
            {cash || company ? null : (
              <Link
                href="/settings/paying"
                className={`mt-3 inline-flex min-h-11 items-center ${link}`}
              >
                {W.fileSettings}
              </Link>
            )}
          </Card>
        ) : null}

        {hidden ? (
          <p className="text-muted">
            {W.salariesHidden(
              show.count(hidden.people),
              show.money(hidden.amount_minor, run.currency),
            )}
          </p>
        ) : null}
        <TableScroll
          label={W.people}
          head={
            <CardHead id="items" title={approved ? W.markTitle : W.people} line>
              {approved && office && left.length > 0 ? (
                <DialogForm
                  action={markPaid}
                  button={W.markAll(left.length)}
                  look={file || cash ? "primary" : "secondary"}
                  small
                  title={W.allPaidTitle}
                  about={W.markAbout}
                  save={W.markAll(left.length)}
                  saving={W.marking}
                >
                  {paidFields()}
                </DialogForm>
              ) : null}
            </CardHead>
          }
          foot={
            <Pages
              label={W.people}
              page={page}
              total={run.items.length}
              hrefFor={pageHref(`/paying/${id}`, {})}
            />
          }
        >
          <Table>
            <thead>
              <tr>
                <Th>{W.to}</Th>
                <Th className="@max-2xl:hidden">{W.goesTo}</Th>
                <Th numeric>{W.amount}</Th>
                <Th>{W.state}</Th>
              </tr>
            </thead>
            <tbody>
              {pageOf(run.items, page).map((i) => {
                const account = <Account item={i} />;
                return (
                  <tr key={i.id} className="align-top">
                    <Td>
                      <span className="font-semibold break-words">{i.name}</span>
                      <span className="block text-sm text-muted">
                        <What item={i} show={show} />
                      </span>
                      <KeptBack item={i} currency={run.currency} show={show} />
                      <span className="mt-1 block text-sm @2xl:hidden">{account}</span>
                    </Td>
                    <Td className="@max-2xl:hidden">{account}</Td>
                    <Td numeric className="font-semibold">
                      {i.paid_minor !== null && i.paid_minor !== i.amount_minor
                        ? W.paidOf(
                            show.money(i.paid_minor, run.currency),
                            show.money(i.amount_minor, run.currency),
                          )
                        : show.money(i.amount_minor, run.currency)}
                    </Td>
                    <Td>
                      <State look={waiting ? "quiet" : ITEM_LOOK[i.state]}>
                        {W.itemStates[i.state]}
                      </State>
                      {i.settled_on ? (
                        <span className="mt-1 block text-sm text-muted">
                          {[
                            show.day(i.settled_on),
                            i.reference ? W.reference(i.reference) : "",
                            i.reason ?? "",
                          ]
                            .filter(Boolean)
                            .join(". ")}
                        </span>
                      ) : null}
                      {approved && office && i.state === "open" ? (
                        <div className="mt-2 flex flex-wrap gap-2">
                          <DialogForm
                            action={markPaid}
                            button={W.markPaid}
                            named={i.name}
                            small
                            title={W.paidTitle(i.name)}
                            save={W.markPaid}
                            saving={W.marking}
                          >
                            {paidFields(i)}
                          </DialogForm>
                          <DialogForm
                            action={markFailed}
                            button={W.markFailed}
                            named={i.name}
                            look="ghost"
                            small
                            title={W.failedTitle(i.name)}
                            about={W.failedAbout}
                            save={words.setup.save}
                          >
                            <input type="hidden" name="run" value={id} />
                            <input type="hidden" name="item" value={i.id} />
                            <FormField name="date" label={W.failedOn} required>
                              <Input type="date" defaultValue={basics.today} max={basics.today} />
                            </FormField>
                            <FormField name="why" label={W.failedWhy} required>
                              <Input maxLength={300} autoComplete="off" />
                            </FormField>
                          </DialogForm>
                        </div>
                      ) : null}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </TableScroll>

        <Card aria-labelledby="steps">
          <CardHead id="steps" title={W.steps} line />
          <ol className="divide-y divide-border">
            {steps.map((s) => (
              <li key={s.id} className="px-4 py-3 sm:px-6">
                <span className="font-semibold">{W.step[s.step as keyof typeof W.step]}</span>{" "}
                <span className="text-muted">{[s.person, s.when].filter(Boolean).join(", ")}</span>
                {s.note ? (
                  <span className="block break-words">
                    {s.step === "marked" ? markedText(s.note) : s.note}
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </>
  );
}

/** "3/1": how many were paid and how many failed in one step. */
function markedText(note: string): string {
  const [paid = 0, failed = 0] = note.split("/").map(Number);
  return W.marked(paid, failed);
}

function SendBack({ id }: { id: string }) {
  return (
    <DialogForm
      action={returnRun}
      button={W.sendBack}
      title={W.sendBackTitle}
      save={W.sendBack}
      saving={words.buttons.working}
    >
      <WhyFields id={id} label={W.what} />
    </DialogForm>
  );
}

function WhyFields({ id, label }: { id: string; label: string }) {
  return (
    <>
      <input type="hidden" name="id" value={id} />
      <FormField name="why" label={label} required>
        <Input maxLength={300} autoComplete="off" />
      </FormField>
    </>
  );
}

function SendFields({ id, today }: { id: string; today: string }) {
  return (
    <>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="date" value={today} />
    </>
  );
}

function RateFields(props: { currency: string; label: string; divides: boolean }) {
  return (
    <>
      <input type="hidden" name="fx_divides" value={String(props.divides)} />
      <RateField name="fx_rate" {...props} />
    </>
  );
}

function Account({ item: { payee_details: d } }: { item: RunItem }) {
  if (!d) return W.cash;
  return (
    <span className="break-words">
      <span className="font-medium whitespace-nowrap tabular-nums">{d.number}</span>
      <span className="block text-sm text-muted">
        {[d.holder, d.company, d.branch].filter(Boolean).join(", ")}
      </span>
    </span>
  );
}

/** The tax that stays back from this supplier (FIN-99). */
function KeptBack({ item, currency, show }: { item: RunItem; currency: string; show: Show }) {
  const lines = item.lines.filter((l) => l.kept_minor > 0);
  if (lines.length === 0) return null;
  const names = [...new Set(lines.flatMap((l) => l.kept_taxes?.name ?? []))].join(", ");
  const sum = lines.reduce((s, l) => s + l.kept_minor, 0);
  return (
    <span className="block text-sm text-muted">
      {`${words.kept.back(names)}: ${show.money(sum, currency)}`}
    </span>
  );
}

function What({ item, show }: { item: RunItem; show: Show }) {
  const parts: React.ReactNode[] = item.lines.map((l) =>
    l.bill_id ? (
      <Link
        key={l.id}
        href={`/bills/${l.bill_id}`}
        className={`inline-flex min-h-11 items-center ${link}`}
      >
        {billName(l.bills?.number ?? null)}
      </Link>
    ) : (
      <span key={l.id}>{W.salaryOf(show.month(l.payslips?.payroll_runs.period_month ?? ""))}</span>
    ),
  );
  return parts.flatMap((part, i) => (i === 0 ? [part] : [", ", part]));
}
