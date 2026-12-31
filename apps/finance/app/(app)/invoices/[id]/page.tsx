import { WriteLink } from "@/components/reads";
import { todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmAction } from "@/components/action-form";
import { Versions } from "@/components/attention/versions";
import { PlaceCard } from "@/components/labels/place-card";
import { HoursCard } from "@/components/projects/hours-card";
import { PageHeader } from "@/components/page-head";
import { NumberWaits } from "@/components/books/number-waits";
import { MarkForm } from "@/components/selling/mark-form";
import { PaperSheet } from "@/components/selling/paper-sheet";
import { SendDialog } from "@/components/selling/send-dialog";
import { LinkCard, OnePress, SentCard, SideCard } from "@/components/selling/side";
import { State } from "@/components/state";
import { getShow } from "@/lib/business";
import type { Method } from "@/lib/document";
import { loadDocument, loadPaper } from "@/lib/documents";
import { fullName } from "@/lib/invoice-name";
import { getSettings } from "@/lib/org";
import { reminderFor } from "@/lib/reminders";
import { MANAGER, READERS } from "@/lib/roles";
import { invoiceState, loadCredits, requireSalesReader } from "@/lib/selling";
import { sendingFor } from "@/lib/send";
import { memberHas } from "@/lib/session";
import { loadVersions } from "@/lib/versions";
import { words } from "@/words";
import { cancelSelling, deleteDraft, finishDraft, finishMessage, putCredit } from "../actions";

const W = words.selling;
export const metadata: Metadata = { title: W.title };
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ done?: string }>;
};

/** One invoice, the way the customer sees it, with what can be done with it beside it. */
export default async function InvoicePage({ params, searchParams }: Props) {
  const { supabase, member } = await requireSalesReader();
  const [{ id }, { done }] = await Promise.all([params, searchParams]);
  const doc = isUuid(id) ? await loadDocument(supabase, "invoice", id) : null;
  if (!doc) notFound();
  const office = memberHas(member, MANAGER);
  const isStaff = !memberHas(member, READERS);
  const draft = doc.status === "draft";
  const waits = doc.status === "issued" || doc.status === "partially_paid";
  const [paper, show, settings, allocations, credits, messages, numbers] = await Promise.all([
    loadPaper(doc),
    getShow(),
    getSettings(),
    supabase
      .from("allocations")
      .select(
        "id, amount_minor, allocated_on, payment_id, credit_id, credit_note_id, sales_payments(prefix, receipt_number), credit_notes(prefix, number)",
      )
      .eq("invoice_id", id)
      .eq("status", "posted")
      .order("allocated_on")
      .order("created_at")
      .limit(200)
      .then(rows),
    waits ? loadCredits(supabase, doc.contact) : [],
    supabase
      .from("paid_messages")
      .select("id, method, reference, note, created_at")
      .eq("invoice_id", id)
      .is("done_at", null)
      .order("created_at")
      .then(rows),
    draft
      ? supabase
          .from("waiting_numbers")
          .select("invoice_id, problem")
          .eq("invoice_id", id)
          .maybeSingle()
          .then(rows)
      : null,
  ]);
  const versions = draft ? await loadVersions(supabase, id, show) : [];
  const today = todayIso(settings.timezone);
  const reminder = await reminderFor(supabase, doc, today);
  const state = invoiceState(doc.status, waits && doc.due !== null && doc.due < today);
  const money = (minor: number) => show.money(minor, doc.currency);
  const fits = credits.filter((c) => c.currency === doc.currency);
  const pdf = `/invoices/file/invoice/${id}/pdf`;
  const noNumber = numbers !== null;
  const said = !noNumber && done && done in W.done ? W.done[done as keyof typeof W.done] : null;
  return (
    <>
      <PageHeader
        title={doc.number ? W.invoice(doc.number) : W.draftInvoice}
        back={{ href: "/invoices", label: W.backTo }}
        sign={<State look={state.look}>{state.label}</State>}
        actions={
          draft ? (
            <>
              <ConfirmAction
                action={finishDraft}
                fields={{ id, kind: "invoice" }}
                triggerLabel={W.finishNow}
                triggerVariant="accent"
                triggerSize="md"
                variant="primary"
                title={W.finishAsk(money(doc.total))}
                description={W.finishAbout}
                confirmLabel={W.finishNow}
              />
              <WriteLink
                href={`/invoices/${id}/edit`}
                className={buttonVariants({ variant: "secondary" })}
              >
                {W.change}
              </WriteLink>
              <ConfirmAction
                action={deleteDraft}
                fields={{ id, kind: "invoice" }}
                triggerLabel={W.deleteDraft}
                triggerSize="md"
                title={W.deleteAsk}
                description={W.deleteAbout}
                confirmLabel={W.deleteDraft}
              />
            </>
          ) : (
            <>
              {waits ? (
                <WriteLink
                  href={`/invoices/pay?customer=${doc.contact}&invoice=${id}`}
                  className={buttonVariants({ variant: "accent" })}
                >
                  {W.receive}
                </WriteLink>
              ) : null}
              {doc.status === "void" ? null : (
                <SendDialog
                  key={done}
                  {...await sendingFor(supabase, doc)}
                  pdf={pdf}
                  start={done === "sent"}
                />
              )}
              {reminder ? (
                <SendDialog
                  {...await sendingFor(supabase, doc, reminder)}
                  pdf={pdf}
                  label={W.remind}
                />
              ) : null}
              <a
                href={pdf}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ variant: "secondary" })}
              >
                {W.openPdf}
              </a>
            </>
          )
        }
      />
      {noNumber ? <NumberWaits problem={numbers.problem} /> : null}
      {said ? (
        <Alert tone={done === "both" ? "warning" : "success"} className="mb-5">
          {said}
        </Alert>
      ) : null}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <PaperSheet paper={paper} />
        <div className="flex flex-col gap-4">
          <Versions list={versions} edit={`/invoices/${id}/edit`} />
          {messages.map((m) => (
            <SideCard key={m.id} title={W.says}>
              <p>{W.saysAbout(words.papers.methods[m.method as Method], show.day(m.created_at))}</p>
              {[m.reference, m.note].filter(Boolean).map((text) => (
                <p key={text} className="break-words text-ink-soft">
                  {text}
                </p>
              ))}
              <p className="mt-1.5 mb-3 text-sm text-muted">{W.saysCheck}</p>
              <OnePress action={finishMessage} fields={{ id: m.id }} variant="secondary">
                {W.saysDone}
              </OnePress>
            </SideCard>
          ))}
          {fits.map((c) => (
            <SideCard key={c.id}>
              <p className="mb-3">{W.creditOf(money(c.left))}</p>
              <OnePress
                action={putCredit}
                fields={{
                  id: crypto.randomUUID(),
                  credit: c.id,
                  invoice: id,
                  amount: String(Math.min(c.left, doc.open)),
                }}
              >
                {W.putCredit(money(Math.min(c.left, doc.open)))}
              </OnePress>
            </SideCard>
          ))}
          {draft ? null : (
            <SideCard title={W.money}>
              <p className="text-sm text-muted">{doc.open > 0 ? W.stillOpen : W.nothingOpen}</p>
              {doc.open > 0 ? (
                <p className="font-display text-[26px] leading-tight font-bold tabular-nums">
                  {money(doc.open)}
                </p>
              ) : null}
              {allocations.length > 0 ? (
                <ul className="mt-3 max-h-96 divide-y divide-border overflow-y-auto border-t border-border">
                  {allocations.map((a) => {
                    const day = show.shortDay(a.allocated_on);
                    const [href, name] = a.payment_id
                      ? [
                          `/invoices/payments/${a.payment_id}`,
                          a.sales_payments &&
                            fullName(a.sales_payments.prefix, a.sales_payments.receipt_number),
                        ]
                      : [
                          a.credit_note_id && `/invoices/credit-notes/${a.credit_note_id}`,
                          a.credit_notes && fullName(a.credit_notes.prefix, a.credit_notes.number),
                        ];
                    return (
                      <li key={a.id} className="py-2.5">
                        <p className="flex justify-between gap-3">
                          <span>
                            {a.payment_id
                              ? W.paidOn(day)
                              : a.credit_note_id
                                ? W.creditedOn(day)
                                : W.creditUsedOn(day)}
                          </span>
                          <span className="font-semibold tabular-nums">
                            {money(a.amount_minor)}
                          </span>
                        </p>
                        {href ? (
                          <Link
                            href={href}
                            className="inline-flex min-h-11 min-w-11 items-center text-sm font-medium text-primary underline underline-offset-[3px]"
                          >
                            {name}
                          </Link>
                        ) : office ? (
                          <ConfirmAction
                            action={cancelSelling}
                            fields={{ id: a.id, what: "credit_use" }}
                            triggerLabel={W.takeBack}
                            title={W.takeBackAsk}
                            description={W.takeBackAbout}
                            confirmLabel={W.takeBack}
                            reasonLabel={W.reason}
                          />
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </SideCard>
          )}
          <PlaceCard
            db={supabase}
            kind="invoice"
            id={id}
            change={office && !draft && doc.status !== "void"}
            reads={!isStaff}
          />
          {isStaff ? null : <HoursCard db={supabase} id={id} draft={draft && office} />}
          {draft ? null : <LinkCard db={supabase} id={id} />}
          {draft ? null : <SentCard db={supabase} id={id} />}
          {office && !draft && doc.status !== "void" ? (
            <SideCard title={words.menu.more}>
              <div className="flex flex-wrap gap-2.5">
                <Link
                  href={`/invoices/${id}/credit`}
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                >
                  {W.credit}
                </Link>
                <WriteLink
                  href={`/invoices/repeating/new?from=${id}`}
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                >
                  {words.repeating.repeat}
                </WriteLink>
                {doc.mark ? null : <MarkForm id={id} today={today} />}
                {allocations.length === 0 ? (
                  <ConfirmAction
                    action={cancelSelling}
                    fields={{ id, what: "invoice" }}
                    triggerLabel={W.cancelInvoice}
                    title={W.cancelInvoiceAsk}
                    description={W.cancelInvoiceAbout}
                    confirmLabel={W.cancelInvoice}
                    reasonLabel={W.reason}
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
