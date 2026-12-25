import { renderGuestReceiptPdf } from "@corex/pdf";
import { isUuid } from "@corex/product/ids";
import { pdfResponse, toMoney } from "@corex/product/pdf";
import { rows } from "@corex/product/queries";
import { notFound } from "next/navigation";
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
  const size = (n: number) => Math.abs(n);
  const pdf = await renderGuestReceiptPdf({
    org: await letterhead(),
    timezone: settings.timezone,
    number: p.receipt,
    refund: p.amount_minor < 0,
    guest: bill.guest_name,
    bill: bill.number,
    amount: toMoney(size(p.amount_minor), p.currency),
    how: methodName(p.method),
    reference: p.reference,
    rate: p.lrd_per_usd ? rateWords(p.lrd_per_usd) : null,
    countsFor: p.lrd_per_usd ? toMoney(size(p.counts_minor), bill.currency) : null,
    at: p.taken_at,
    by: nameOf(p.taken_by),
    toCheck: p.state === "to_check",
    takenBack:
      p.state === "not_found"
        ? "The money was not found"
        : p.kind === "correction"
          ? p.reason
          : (back?.reason ?? null),
    balance: toMoney(bill.balance_minor, bill.currency),
    generatedAt: new Date(),
  });
  return pdfResponse(pdf, `Receipt-${p.receipt}.pdf`);
}
