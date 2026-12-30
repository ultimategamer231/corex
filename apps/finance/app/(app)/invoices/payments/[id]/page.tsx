import { isUuid } from "@corex/product/ids";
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
import { invoiceName } from "@/lib/invoice-name";
import { MANAGER } from "@/lib/roles";
import { requireSalesReader } from "@/lib/selling";
import { sendingFor } from "@/lib/send";
import { memberHas } from "@/lib/session";
import { rows } from "@corex/product/queries";
import { words } from "@/words";
import { cancelSelling } from "../../actions";

const W = words.selling;
const P = W.payment;
export const metadata: Metadata = { title: W.pay.title };
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ done?: string }>;
};
const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline underline-offset-[3px]";

/** A payment of a customer: its receipt, and what it paid. */
export default async function PaymentPage({ params, searchParams }: Props) {
  const { supabase, member } = await requireSalesReader();
  const [{ id }, { done }] = await Promise.all([params, searchParams]);
  const doc = isUuid(id) ? await loadDocument(supabase, "receipt", id) : null;
  if (!doc) notFound();
  const [paper, invoices] = await Promise.all([
    loadPaper(doc),
    supabase
      .from("allocations")
      .select("id, sales_invoices(id, number, prefix, series, old_number)")
      .eq("payment_id", id)
      .order("created_at")
      .limit(200)
      .then(rows),
  ]);
  const cancelled = doc.status === "void";
  const office = memberHas(member, MANAGER);
  const pdf = `/invoices/file/receipt/${id}/pdf`;
  return (
    <>
      <PageHeader
        title={W.receipt(doc.number)}
        back={{ href: "/invoices", label: W.backTo }}
        sign={
          cancelled ? (
            <State look="quiet">{W.state.void}</State>
          ) : (
            <State look="done">{W.state.paid}</State>
          )
        }
        actions={
          <>
            {cancelled ? null : (
              <SendDialog
                {...await sendingFor(supabase, doc)}
                pdf={pdf}
                main={done !== undefined}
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
      {done === "paid" || done === "deposit" ? (
        <Alert tone="success" className="mb-5">
          {W.done[done]}
        </Alert>
      ) : null}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,44rem)_20rem]">
        <PaperSheet paper={paper} />
        <div className="flex flex-col gap-4">
          {invoices.length > 0 ? (
            <SideCard title={P.paidFor}>
              <ul className="max-h-96 overflow-y-auto">
                {invoices.map((a) =>
                  a.sales_invoices ? (
                    <li key={a.id}>
                      <Link className={link} href={`/invoices/${a.sales_invoices.id}`}>
                        {invoiceName(a.sales_invoices)}
                      </Link>
                    </li>
                  ) : null,
                )}
              </ul>
            </SideCard>
          ) : null}
          <LinkCard db={supabase} id={id} />
          <SentCard db={supabase} id={id} />
          {office ? (
            <SideCard title={words.menu.more}>
              <Link className={link} href={`/transactions/${id}`}>
                {P.openEntry}
              </Link>
              {cancelled ? null : (
                <div className="mt-2">
                  <ConfirmAction
                    action={cancelSelling}
                    fields={{ id, what: "payment" }}
                    triggerLabel={P.cancel}
                    title={P.cancelAsk}
                    description={P.cancelAbout}
                    confirmLabel={P.cancel}
                    reasonLabel={W.reason}
                  />
                </div>
              )}
            </SideCard>
          ) : null}
        </div>
      </div>
    </>
  );
}
