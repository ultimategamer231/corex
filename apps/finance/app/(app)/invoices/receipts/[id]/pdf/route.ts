import { renderReceiptPdf } from "@corex/pdf";
import { notFound } from "next/navigation";
import { todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { invoiceName } from "@/lib/invoice-name";
import { getSettings, letterhead } from "@/lib/org";
import { pdfResponse, toMoney } from "@corex/product/pdf";
import { rows } from "@corex/product/queries";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

const METHODS = ["cash", "mobile_money", "bank", "other"] as const;

/** When the money came: the moment it was entered, or noon of an earlier day it was entered for. */
function receivedAt(day: string, enteredAt: string, timezone: string): string {
  return todayIso(timezone, new Date(enteredAt)) === day ? enteredAt : `${day}T12:00:00Z`;
}

/** Receipt PDF; a voided payment's receipt stays printable, marked void (CORE-07). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(MANAGER);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const payment = await supabase
    .from("sales_payments")
    .select(
      "receipt_number, method, status, void_reason, created_at, money_entries!inner(entry_date, amount_minor, currency, reference), allocations(invoice_id)",
    )
    .eq("receipt_id", id)
    .maybeSingle()
    .then(rows);
  const invoiceId = payment?.allocations[0]?.invoice_id;
  if (!payment || !invoiceId) notFound();
  const [invoice, settled, settings] = await Promise.all([
    supabase
      .from("sales_invoices")
      .select("number, series, old_number, total_minor, counterparties(name)")
      .eq("id", invoiceId)
      .maybeSingle()
      .then(rows),
    supabase
      .from("allocations")
      .select("amount_minor, sales_payments!inner(created_at)")
      .eq("invoice_id", invoiceId)
      .eq("status", "posted")
      .then(rows),
    getSettings(),
  ]);
  if (!invoice?.number) notFound();
  const money = payment.money_entries;
  const paidSoFar = settled
    .filter((a) => a.sales_payments.created_at <= payment.created_at)
    .reduce((sum, a) => sum + Number(a.amount_minor), 0);
  const pdf = await renderReceiptPdf({
    org: await letterhead(),
    timezone: settings.timezone,
    number: payment.receipt_number,
    invoiceNumber: invoiceName(invoice),
    receivedFrom: invoice.counterparties?.name ?? "Customer",
    amount: toMoney(money.amount_minor, money.currency),
    method: METHODS.find((m) => m === payment.method) ?? "other",
    reference: money.reference,
    receivedAt: receivedAt(money.entry_date, payment.created_at, settings.timezone),
    balanceAfter: toMoney(Math.max(0, Number(invoice.total_minor) - paidSoFar), money.currency),
    voidReason: payment.status === "void" ? (payment.void_reason ?? "Voided") : null,
    generatedAt: new Date(),
  });
  return pdfResponse(pdf, `RCT-${String(payment.receipt_number).padStart(6, "0")}.pdf`);
}
