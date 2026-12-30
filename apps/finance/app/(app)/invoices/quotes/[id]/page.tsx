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
import { PageHeader } from "@/components/page-head";
import { PaperSheet } from "@/components/selling/paper-sheet";
import { SendDialog } from "@/components/selling/send-dialog";
import { LinkCard, OnePress, SentCard, SideCard } from "@/components/selling/side";
import { State } from "@/components/state";
import { getShow } from "@/lib/business";
import { loadDocument, loadPaper } from "@/lib/documents";
import { getSettings } from "@/lib/org";
import { quoteState, requireSalesReader } from "@/lib/selling";
import { sendingFor } from "@/lib/send";
import { loadVersions } from "@/lib/versions";
import { words } from "@/words";
import { answerQuote, deleteDraft, finishDraft, quoteToInvoice } from "../../actions";

const W = words.selling;
export const metadata: Metadata = { title: W.tab.quotes };
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ done?: string }>;
};

export default async function QuotePage({ params, searchParams }: Props) {
  const { supabase } = await requireSalesReader();
  const [{ id }, { done }] = await Promise.all([params, searchParams]);
  const doc = isUuid(id) ? await loadDocument(supabase, "quote", id) : null;
  if (!doc) notFound();
  const [paper, show, settings, quote] = await Promise.all([
    loadPaper(doc),
    getShow(),
    getSettings(),
    supabase
      .from("quotes")
      .select("status, valid_until, invoice_id")
      .eq("id", id)
      .maybeSingle()
      .then(rows),
  ]);
  if (!quote) notFound();
  const draft = quote.status === "draft";
  const versions = draft ? await loadVersions(supabase, id, show) : [];
  const state = quoteState(quote, todayIso(settings.timezone));
  const pdf = `/invoices/file/quote/${id}/pdf`;
  const said = done && done in W.done ? W.done[done as keyof typeof W.done] : null;
  return (
    <>
      <PageHeader
        title={doc.number ? W.quote(doc.number) : W.draftQuote}
        back={{ href: "/invoices/quotes", label: W.backToQuotes }}
        sign={<State look={state.look}>{state.label}</State>}
        actions={
          draft ? (
            <>
              <ConfirmAction
                action={finishDraft}
                fields={{ id, kind: "quote" }}
                triggerLabel={W.finishNow}
                triggerVariant="accent"
                triggerSize="md"
                variant="primary"
                title={W.finishAsk(show.money(doc.total, doc.currency))}
                description={W.finishQuoteAbout}
                confirmLabel={W.finishNow}
              />
              <WriteLink
                href={`/invoices/quotes/${id}/edit`}
                className={buttonVariants({ variant: "secondary" })}
              >
                {W.change}
              </WriteLink>
              <ConfirmAction
                action={deleteDraft}
                fields={{ id, kind: "quote" }}
                triggerLabel={W.deleteDraft}
                triggerSize="md"
                title={W.deleteAsk}
                description={W.deleteAbout}
                confirmLabel={W.deleteDraft}
              />
            </>
          ) : (
            <>
              <SendDialog
                key={done}
                {...await sendingFor(supabase, doc)}
                pdf={pdf}
                start={done === "sent"}
                main={quote.invoice_id === null && quote.status === "sent"}
              />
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
      {said ? (
        <Alert tone={done === "both" ? "warning" : "success"} className="mb-5">
          {said}
        </Alert>
      ) : null}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <PaperSheet paper={paper} />
        {versions.length > 0 ? (
          <div className="flex flex-col gap-4">
            <Versions list={versions} edit={`/invoices/quotes/${id}/edit`} />
          </div>
        ) : null}
        {draft ? null : (
          <div className="flex flex-col gap-4">
            <SideCard title={W.stateColumn}>
              <div className="flex flex-col gap-2.5">
                {quote.invoice_id ? (
                  <Link
                    href={`/invoices/${quote.invoice_id}`}
                    className={buttonVariants({ variant: "primary" })}
                  >
                    {W.seeInvoice}
                  </Link>
                ) : (
                  <>
                    <OnePress
                      action={quoteToInvoice}
                      fields={{ id, invoice: crypto.randomUUID() }}
                      variant={quote.status === "accepted" ? "accent" : "primary"}
                    >
                      {W.toInvoice}
                    </OnePress>
                    {quote.status === "accepted" ? null : (
                      <OnePress
                        action={answerQuote}
                        fields={{ id, answer: "yes" }}
                        variant="secondary"
                      >
                        {W.acceptQuote}
                      </OnePress>
                    )}
                    {quote.status === "declined" ? null : (
                      <OnePress
                        action={answerQuote}
                        fields={{ id, answer: "no" }}
                        variant="secondary"
                      >
                        {W.declineQuote}
                      </OnePress>
                    )}
                  </>
                )}
              </div>
            </SideCard>
            <LinkCard db={supabase} id={id} />
            <SentCard db={supabase} id={id} />
          </div>
        )}
      </div>
    </>
  );
}
