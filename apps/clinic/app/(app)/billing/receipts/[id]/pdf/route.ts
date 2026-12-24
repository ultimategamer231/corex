import { renderReceiptPdf } from "@corex/pdf";
import { notFound } from "next/navigation";
import { personName } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { getSettings, letterhead } from "@/lib/org";
import { pdfResponse, toMoney } from "@corex/product/pdf";
import { rows } from "@corex/product/queries";
import { BILLING } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

const METHODS = ["cash", "mobile_money", "bank", "other"] as const;

/** Receipt PDF; a voided payment's receipt stays printable, marked void (CORE-07). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(BILLING);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const receipt = await supabase
    .from("receipts")
    .select(
      "number, payments(id, invoice_id, amount_minor, currency, method, reference, received_at, status, void_reason), receipt_payments(payments(id, amount_minor, method, reference))",
    )
    .eq("id", id)
    .maybeSingle()
    .then(rows);
  const payment = receipt?.payments;
  if (!receipt || !payment) notFound();
  const methodOf = (method: string) => METHODS.find((m) => m === method) ?? "other";
  // The first way of paying carries the receipt; the others are listed on it (CLN-33).
  const parts = [payment, ...receipt.receipt_payments.flatMap((r) => r.payments ?? [])].map(
    (p) => ({
      method: methodOf(p.method),
      amount: toMoney(p.amount_minor, payment.currency),
      reference: p.reference,
    }),
  );
  const amount = parts.reduce((sum, p) => sum + BigInt(p.amount.amountMinor), 0n);
  const [bill, balance, earlier, settings] = await Promise.all([
    supabase
      .from("invoices")
      .select("number, party_id")
      .eq("id", payment.invoice_id)
      .maybeSingle()
      .then(rows),
    supabase
      .from("invoice_balances")
      .select("total_minor")
      .eq("invoice_id", payment.invoice_id)
      .maybeSingle()
      .then(rows),
    supabase
      .from("payments")
      .select("amount_minor")
      .eq("invoice_id", payment.invoice_id)
      .eq("status", "posted")
      .lte("received_at", payment.received_at)
      .then(rows),
    getSettings(),
  ]);
  if (!bill?.number) notFound();
  const patient = await supabase
    .from("patients")
    .select("first_name, middle_name, last_name")
    .eq("id", bill.party_id)
    .maybeSingle()
    .then(rows);
  const paidSoFar = earlier.reduce((sum, p) => sum + Number(p.amount_minor), 0);
  const pdf = await renderReceiptPdf({
    org: await letterhead(),
    timezone: settings.timezone,
    number: receipt.number,
    invoiceNumber: bill.number,
    receivedFrom: patient ? personName(patient) : "Patient",
    amount: toMoney(String(amount), payment.currency),
    method: methodOf(payment.method),
    parts,
    reference: payment.reference,
    receivedAt: payment.received_at,
    balanceAfter: toMoney(
      Math.max(0, Number(balance?.total_minor ?? 0) - paidSoFar),
      payment.currency,
    ),
    voidReason: payment.status === "void" ? (payment.void_reason ?? "Voided") : null,
    generatedAt: new Date(),
  });
  return pdfResponse(pdf, `RCT-${String(receipt.number).padStart(6, "0")}.pdf`);
}
