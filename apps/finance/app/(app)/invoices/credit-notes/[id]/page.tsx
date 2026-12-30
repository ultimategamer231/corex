import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmAction } from "@/components/action-form";
import { PageHeader } from "@/components/page-head";
import { PaperSheet } from "@/components/selling/paper-sheet";
import { SendDialog } from "@/components/selling/send-dialog";
import { LinkCard, SentCard, SideCard } from "@/components/selling/side";
import { State } from "@/components/state";
import { loadDocument, loadPaper } from "@/lib/documents";
import { MANAGER } from "@/lib/roles";
import { requireSalesReader } from "@/lib/selling";
import { sendingFor } from "@/lib/send";
import { memberHas } from "@/lib/session";
import { words } from "@/words";
import { cancelSelling } from "../../actions";

const W = words.selling;
export const metadata: Metadata = { title: W.tab.creditNotes };
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ done?: string }>;
};

export default async function CreditNotePage({ params, searchParams }: Props) {
  const { supabase, member } = await requireSalesReader();
  const [{ id }, { done }] = await Promise.all([params, searchParams]);
  const doc = isUuid(id) ? await loadDocument(supabase, "credit_note", id) : null;
  if (!doc) notFound();
  const [paper, note] = await Promise.all([
    loadPaper(doc),
    supabase.from("credit_notes").select("invoice_id").eq("id", id).maybeSingle().then(rows),
  ]);
  const cancelled = doc.status === "void";
  const pdf = `/invoices/file/credit_note/${id}/pdf`;
  return (
    <>
      <PageHeader
        title={W.creditNote(doc.number)}
        back={{ href: "/invoices/credit-notes", label: W.backToCreditNotes }}
        sign={cancelled ? <State look="quiet">{W.state.void}</State> : null}
        actions={
          <>
            {cancelled ? null : (
              <SendDialog
                {...await sendingFor(supabase, doc)}
                pdf={pdf}
                main={done === "credited"}
              />
            )}
            <a
              href={pdf}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ variant: "secondary" })}
            >
              {W.openPdf}
            </a>
          </>
        }
      />
      {done === "credited" ? (
        <Alert tone="success" className="mb-5">
          {W.done.credited}
        </Alert>
      ) : null}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <PaperSheet paper={paper} />
        <div className="flex flex-col gap-4">
          <SideCard title={W.forInvoice}>
            <Link
              href={`/invoices/${note?.invoice_id ?? ""}`}
              className="inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline underline-offset-[3px]"
            >
              {doc.invoice}
            </Link>
          </SideCard>
          <LinkCard db={supabase} id={id} />
          <SentCard db={supabase} id={id} />
          {memberHas(member, MANAGER) && !cancelled ? (
            <SideCard title={words.menu.more}>
              <ConfirmAction
                action={cancelSelling}
                fields={{ id, what: "credit_note" }}
                triggerLabel={W.crediting.cancel}
                title={W.crediting.cancelAsk}
                description={W.crediting.cancelAbout}
                confirmLabel={W.crediting.cancel}
                reasonLabel={W.reason}
              />
            </SideCard>
          ) : null}
        </div>
      </div>
    </>
  );
}
