import { renderInvoicePdf } from "@corex/pdf";
import { notFound } from "next/navigation";
import { isUuid } from "@corex/product/ids";
import { invoiceName } from "@/lib/invoice-name";
import { getSettings, letterhead } from "@/lib/org";
import { pdfResponse, toMoney } from "@corex/product/pdf";
import { rows } from "@corex/product/queries";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

/** Invoice PDF with letterhead, number and generation time (CORE-10). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(MANAGER);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const invoice = await supabase
    .from("sales_invoices")
    .select(
      "number, series, old_number, currency, status, issue_date, due_date, notes, total_minor, paid_minor, counterparties(name, phone, email), sales_lines(line_no, description, quantity, unit_price_minor, amount_minor)",
    )
    .eq("id", id)
    .maybeSingle()
    .then(rows);
  if (!invoice?.number || invoice.status === "draft") notFound();
  const settings = await getSettings();
  const lines = invoice.sales_lines.sort((a, b) => a.line_no - b.line_no);
  const customer = invoice.counterparties;
  const c = invoice.currency;
  const total = Number(invoice.total_minor);
  const paid = Number(invoice.paid_minor);
  const pdf = await renderInvoicePdf({
    org: await letterhead(),
    timezone: settings.timezone,
    number: invoiceName(invoice),
    status: invoice.status as "issued" | "partially_paid" | "paid" | "void",
    issueDate: invoice.issue_date ?? new Date().toISOString(),
    dueDate: invoice.due_date,
    billTo: {
      name: customer?.name ?? "Customer",
      detail: [customer?.phone, customer?.email].filter(Boolean).join(", ") || undefined,
    },
    lines: lines.map((l) => ({
      description: l.description,
      quantity: String(Number(l.quantity)),
      unit: toMoney(l.unit_price_minor, c),
      amount: toMoney(l.amount_minor, c),
    })),
    total: toMoney(total, c),
    paid: toMoney(paid, c),
    balance: toMoney(invoice.status === "void" ? 0 : total - paid, c),
    notes: invoice.notes,
    generatedAt: new Date(),
  });
  return pdfResponse(pdf, `${invoiceName(invoice).replace(/[^\w-]+/g, "-")}.pdf`);
}
