import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Card } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { CreditForm } from "@/components/selling/credit-form";
import { invoiceName } from "@/lib/invoice-name";
import { loadFormBasics } from "@/lib/money-forms";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { goodsLeft } from "@/lib/stock";
import { words } from "@/words";

const W = words.selling.crediting;
export const metadata: Metadata = { title: words.selling.credit };

export default async function CreditPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(MANAGER);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [invoice, notes, basics] = await Promise.all([
    supabase
      .from("sales_invoices")
      .select(
        "id, number, prefix, series, old_number, status, currency, tax_included, total_minor, paid_minor, credited_minor, sales_lines(id, line_no, description, quantity, amount_minor, tax_minor)",
      )
      .eq("id", id)
      .maybeSingle()
      .then(rows),
    supabase
      .from("credit_notes")
      .select("credit_note_lines(sales_line_id, quantity, amount_minor, tax_minor)")
      .eq("invoice_id", id)
      .eq("status", "issued")
      .then(rows),
    loadFormBasics(),
  ]);
  if (!invoice) notFound();
  if (invoice.status === "draft" || invoice.status === "void") redirect(`/invoices/${id}`);
  const gone = notes.flatMap((n) => n.credit_note_lines);
  const goods = await goodsLeft(supabase, invoice.sales_lines);
  const lines = invoice.sales_lines
    .sort((a, b) => a.line_no - b.line_no)
    .map((l) => {
      const before = gone.filter((g) => g.sales_line_id === l.id);
      const net = before.reduce((sum, g) => sum + g.amount_minor, 0);
      const tax = before.reduce((sum, g) => sum + g.tax_minor, 0);
      // As the invoice shows it: with its tax when the prices have it inside.
      const shown = l.amount_minor + (invoice.tax_included ? l.tax_minor : 0);
      const back = before.map((g) => g.quantity);
      return {
        id: l.id,
        description: l.description,
        quantity: String(Number(l.quantity)),
        shown,
        left: shown - net - (invoice.tax_included ? tax : 0),
        tax: l.tax_minor,
        taxLeft: l.tax_minor - tax,
        back: back.some((q) => q === null)
          ? null
          : String(Math.round(back.reduce((sum: number, q) => sum + Number(q), 0) * 1e4) / 1e4),
        goods: goods.get(l.id),
      };
    })
    .filter((l) => l.left > 0);
  const name = invoiceName(invoice);
  return (
    <>
      <PageHeader
        title={W.title(name)}
        description={W.about}
        back={{ href: `/invoices/${id}`, label: words.selling.invoice(name) }}
      />
      {lines.length === 0 ? (
        <Card className="p-6">{W.nothing}</Card>
      ) : (
        <CreditForm
          id={crypto.randomUUID()}
          invoice={id}
          lines={lines}
          included={invoice.tax_included}
          currency={invoice.currency}
          open={invoice.total_minor - invoice.paid_minor - invoice.credited_minor}
          country={basics.country}
          today={basics.today}
        />
      )}
    </>
  );
}
