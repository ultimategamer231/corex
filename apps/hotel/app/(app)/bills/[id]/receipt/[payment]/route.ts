import { renderGuestReceiptPdf } from "@corex/pdf";
import { isUuid } from "@corex/product/ids";
import { pdfResponse, toMoney } from "@corex/product/pdf";
import { rows } from "@corex/product/queries";
import { notFound, redirect } from "next/navigation";
import { getBill } from "@/lib/bill";
import { methodName, rateWords } from "@/lib/money";
import { getSettings, letterhead } from "@/lib/org";
import { DESK } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { staffNames } from "@/lib/staff";

/** The receipt of one payment. A payment that was taken back stays printable, and says so. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; payment: string }> },
) {
  const { supabase } = await requireRoles(DESK);
  const { id, payment } = await params;
  if (!isUuid(id) || !isUuid(payment)) notFound();
  const [bill, p, back, settings, nameOf] = await Promise.all([
    getBill(id),
    supabase
      .from("bill_payments")
      .select("*")
      .eq("id", payment)
      .eq("bill_id", id)
      .maybeSingle()
      .then(rows),
    supabase
      .from("bill_payments")
      .select("reason")
      .eq("reverses_id", payment)
      .maybeSingle()
      .then(rows),
    getSettings(),
    staffNames(supabase),
  ]);
  if (!bill || !p) notFound();
  // One payment of a company for several invoices has one receipt, with all of it.
  if (p.kind === "payment" && p.part_of) redirect(`/bills/${id}/receipt/${p.part_of}`);
  const [parts, company] = await Promise.all([
    p.kind === "payment" && p.whole_minor
      ? supabase
          .from("bill_payments")
          .select("counts_minor, bills (number)")
          .eq("kind", "payment")
          .or(`id.eq.${p.id},part_of.eq.${p.id}`)
          .order("receipt")
          .then(rows)
      : [],
    bill.company_id
      ? supabase
          .from("company_list")
          .select("owed_minor")
          .eq("id", bill.company_id)
          .maybeSingle()
          .then(rows)
      : null,
  ]);
  const amount = p.kind === "payment" ? (p.whole_minor ?? p.amount_minor) : p.amount_minor;
  const counts = parts.length > 0 ? parts.reduce((t, x) => t + x.counts_minor, 0) : p.counts_minor;
  const size = (n: number) => Math.abs(n);
  const pdf = await renderGuestReceiptPdf({
    org: await letterhead(),
    timezone: settings.timezone,
    number: p.receipt,
    refund: p.amount_minor < 0,
    guest: bill.guest_name,
    bill: parts.length > 0 ? parts.map((x) => x.bills.number).join(", ") : bill.number,
    amount: toMoney(size(amount), p.currency),
    how: methodName(p.method),
    reference: p.reference,
    rate: p.lrd_per_usd ? rateWords(p.lrd_per_usd) : null,
    countsFor: p.lrd_per_usd ? toMoney(size(counts), bill.currency) : null,
    at: p.taken_at,
    by: nameOf(p.taken_by),
    toCheck: p.state === "to_check",
    takenBack:
      p.state === "not_found"
        ? "The money was not found"
        : p.kind === "correction"
          ? p.reason
          : (back?.reason ?? null),
    balance: toMoney(company ? company.owed_minor : bill.balance_minor, bill.currency),
    generatedAt: new Date(),
  });
  return pdfResponse(pdf, `Receipt-${p.receipt}.pdf`);
}
